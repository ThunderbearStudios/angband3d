/**
 * c:\Dev\angband3d\server\public\js\master-bestiary.js
 * MASTER_BESTIARY — Universal Roguelike 3D Monster Resolution & Inspection Taxonomy (v11.7.0)
 *
 * Strict 4-Tier Resolution Pipeline:
 *  - Tier 0: O(1) Bounded LRU Memoization Cache (2048 entries, <0.001 ms hit time)
 *  - Tier 1: Pluggable Realm Manifest Overrides & Semantic Bridge Hints (registerRealm API)
 *  - Tier 2: Universal Morphological Species & Head-Noun Matcher (Status stripped, modifier scaling)
 *  - Tier 3: Isolated Realm-Contextual ASCII Glyph Fallback (Evaluated ONLY when Tier 1 & 2 do not match)
 *
 * Eliminates Cross-Realm Glyph Hijacking & Monochrome ASCII Over-Tinting Forever.
 * Zero-Bloat, Maximum Runtime Speed, Zero-Dependency (Node + Browser compatible).
 */

(function (root) {
    'use strict';

    // ---------------------------------------------------------------------------
    // 1. Constants & Color Palette Helpers
    // ---------------------------------------------------------------------------
    const ANGBAND_COLOR_TABLE = [
        '#000000', '#ffffff', '#808080', '#ff8000', '#c00000', '#008c47', '#0000ff', '#80590d',
        '#595959', '#c0c0c0', '#9900ff', '#ffff00', '#ff4040', '#00ff00', '#00ffff', '#c4a161',
        '#990099', '#99004d', '#009999', '#6b5933', '#ffff99', '#e600e6', '#33e6e6', '#b366ff',
        '#4c4c4c', '#999999', '#ff9933', '#ff3333', '#33cc66', '#3366ff', '#a67326', '#d9b3ff'
    ];

    function resolveColorHex(attr, fallback) {
        if (typeof attr === 'string' && attr.charAt(0) === '#') return attr;
        if (typeof root !== 'undefined' && typeof root.getAngbandColorString === 'function') {
            const c = root.getAngbandColorString(attr);
            if (c) return c;
        }
        if (typeof attr === 'number' && attr >= 0 && attr < ANGBAND_COLOR_TABLE.length) {
            return ANGBAND_COLOR_TABLE[attr];
        }
        return fallback || null;
    }

    function computeSeed(m) {
        if (!m) return 0;
        const raw = m.id !== undefined ? m.id : ((m.x || 0) * 7 + (m.y || 0) * 13);
        if (typeof raw === 'number') return Math.abs(raw | 0);
        let s = 0;
        const str = String(raw);
        for (let i = 0; i < str.length; i++) {
            s = (s * 31 + str.charCodeAt(i)) | 0;
        }
        return Math.abs(s);
    }

    function cleanMonsterName(name) {
        if (!name) return '';
        let s = String(name).trim();
        if (typeof root !== 'undefined' && root.HengTranslate && typeof root.HengTranslate.translateName === 'function') {
            try {
                const tr = root.HengTranslate.translateName(s);
                if (tr) s = tr;
            } catch (_) {}
        }
        return s
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
            .replace(/\s*\((?:tame|peaceful|asleep|hostile|pet|unwary|fleeing|friendly|companion|sleeping|charmed|ally|unhostile|neutral|stunned|confused|afraid)\)/gi, '')
            .replace(/\s*\[(?:tame|peaceful|asleep|hostile|pet|unwary|fleeing|friendly)\]/gi, '')
            .trim();
    }

    function normalizeRealm(realm) {
        if (!realm) return 'angband';
        const r = String(realm).toLowerCase().trim();
        if (r === 'sil' || r === 'sil-q' || r === 'sil_q') return 'silq';
        if (r === 'frog' || r === 'compos' || r === 'frogcompos') return 'frogcomposband';
        if (r === 'heng' || r === 'heng_band') return 'hengband';
        if (r === 'crawl' || r === 'stone_soup') return 'dcss';
        return r;
    }

    // ---------------------------------------------------------------------------
    // 2. Tier 0 — Bounded LRU Memoization Cache (Max 2048 entries)
    // ---------------------------------------------------------------------------
    const CACHE_MAX_SIZE = 2048;
    const _cache = new Map();

    function cacheGet(key) {
        if (!_cache.has(key)) return null;
        const val = _cache.get(key);
        _cache.delete(key);
        _cache.set(key, val);
        return val;
    }

    function cacheSet(key, val) {
        if (_cache.has(key)) {
            _cache.delete(key);
        } else if (_cache.size >= CACHE_MAX_SIZE) {
            const oldestKey = _cache.keys().next().value;
            if (oldestKey !== undefined) _cache.delete(oldestKey);
        }
        _cache.set(key, val);
    }

    function applyInstanceSeed(cfg, seed) {
        const out = Object.assign({}, cfg);
        out.seed = seed;
        if (out._seedTemplates && out._seedTemplates.length > 0) {
            out.templateKey = out._seedTemplates[seed % out._seedTemplates.length];
        }
        if (out._seedWeapons && out._seedWeapons.length > 0) {
            out.weaponKey = out._seedWeapons[seed % out._seedWeapons.length];
        }
        if (out._seedShields && out._seedShields.length > 0) {
            out.shieldKey = out._seedShields[(seed >> 1) % out._seedShields.length];
        }
        if (out._seedCoatVariants && out._seedCoatVariants.length > 0 && !out.tintHex) {
            out.tintHex = out._seedCoatVariants[seed % out._seedCoatVariants.length];
        }
        if (out._tunicPalette && out._tunicPalette.length > 0) {
            out.tintHex = out._tunicPalette[seed % out._tunicPalette.length];
            out.tunicOnlyTint = true;
        }
        if (!out.gender) {
            out.gender = (out.templateKey && out.templateKey.indexOf('female') !== -1) ? 'female' : 'male';
        }
        if (out.templateKey === 'bestiary_worm_mass') {
            if (out.roughness === undefined) out.roughness = 0.26;
            if (out.metalness === undefined) out.metalness = 0.06;
            if (out.tintStrength === undefined) out.tintStrength = 0.85;
        }
        return out;
    }

    // ---------------------------------------------------------------------------
    // 3. Pluggable Realm Manifests & Semantic Hints (Tier 1)
    // ---------------------------------------------------------------------------
    const REALM_MANIFESTS = Object.create(null);

    function registerRealm(realmId, manifest) {
        if (!realmId || !manifest) return;
        const norm = normalizeRealm(realmId);
        const merged = Object.assign(REALM_MANIFESTS[norm] || {}, manifest);
        if (manifest.exactNames || manifest.exact) {
            merged.exact = Object.assign({}, merged.exact || {}, manifest.exact || {}, manifest.exactNames || {});
        }
        const baseProfile = normalizeRealm(manifest.baseGlyphProfile || manifest.inheritsGlyphsFrom || 'angband');
        const glyphMap = manifest.glyphTable || manifest.glyphOverrides;
        if (glyphMap) {
            const parentGlyphs = REALM_GLYPH_TABLES[baseProfile] || REALM_GLYPH_TABLES.angband || {};
            REALM_GLYPH_TABLES[norm] = Object.assign({}, parentGlyphs, glyphMap);
        } else if ((manifest.baseGlyphProfile || manifest.inheritsGlyphsFrom) && !REALM_GLYPH_TABLES[norm]) {
            REALM_GLYPH_TABLES[norm] = Object.assign({}, REALM_GLYPH_TABLES[baseProfile] || REALM_GLYPH_TABLES.angband);
        }
        REALM_MANIFESTS[norm] = merged;
        _cache.clear();
    }

    REALM_MANIFESTS['silq'] = {
        baseGlyphProfile: 'silq',
        patterns: [
            { regex: /\b(balrog|rauko|gothmog|lungorthin|ururauko|sulrauko|ringrauko|kemenrauko|gwathrauko)\b/i, config: { templateKey: 'bestiary_balrog', scale: 2.25, weaponKey: 'ph_sledgehammer', isBalrog: true, isWingedFlame: true, isBoss: true, emissiveHex: '#ff3b00', taxonomy: 'Rauko / Balrog Titan' } },
            { regex: /\b(morgoth|bauglir)\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_morgoth', scale: 2.35, weaponKey: 'ph_sledgehammer', isMorgoth: true, isTitan: true, isBoss: true, tintHex: '#18181b', emissiveHex: '#450a0a', taxonomy: 'Dark Valar / Crowned Titan' } },
            { regex: /\bnessa\b/i, config: { templateKey: 'char_valkyrie', scale: 1.15, isFloating: true, weaponKey: 'item_spear', shieldKey: 'item_shield_raven', emissiveHex: '#fde047', isBoss: true, taxonomy: 'Vala / Nessa' } },
            { regex: /\b(smaug|ancalagon|glaurung|scatha)\b/i, config: { templateKey: 'bestiary_dragon', scale: 1.85, isBoss: true, useAsciiTint: true, taxonomy: 'Great Dragon / Boss' } },
            { regex: /\b(ungoliant|gloomweaver)\b/i, config: { templateKey: 'obj_spider', scale: 1.85, isBoss: true, taxonomy: 'Great Spider / Boss' } },
            { regex: /\b(thorn|tanglethorn|madthorn|nightthorn)\b/i, config: { templateKey: 'env_tanglethorn', scale: 1.05, taxonomy: 'Thorn / Flora' } },
            { regex: /\bmewlip\b/i, config: { templateKey: 'bestiary_zombie', scale: 0.98, taxonomy: 'Undead / Mewlip' } },
            { regex: /\b(naugrim|mim|ibun|khim|azaghal)\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_dwarf', scale: 1.0, weaponKey: 'ph_axe', shieldKey: 'ph_shield', taxonomy: 'Dwarf / Naugrim' } },
            { regex: /\bgrimhawk\b/i, config: { templateKey: 'bestiary_bird', scale: 1.08, isFloating: true, tintHex: '#27272a', isRaptor: true, taxonomy: 'Avian / Grimhawk' } },
            { regex: /\b(crebain|gorcrow)\b/i, config: { templateKey: 'bestiary_bird', scale: 0.92, isFloating: true, tintHex: '#18181b', isCorvid: true, taxonomy: 'Avian / Crebain' } },
            { regex: /\bbarrow[- ]?wight\b/i, config: { templateKey: 'bestiary_skeleton_knight', scale: 1.05, weaponKey: 'item_longsword', shieldKey: 'item_shield_wooden', taxonomy: 'Undead / Wight' } },
            // # ROOT-CAUSE: Prevent Sil-Q 'Shadow spider' / 'Shadow mold' / 'Shadow bat' from matching the undead Shadow/Wraith pattern before head-noun species resolution.
            { regex: /\b(carcharoth|huan)\b/i, config: { templateKey: 'bestiary_wolf', scale: 1.50, isBoss: true, emissiveHex: '#dc2626', taxonomy: 'Great Wolf / Boss' } },
            { regex: /\bdraugluin\b/i, config: { templateKey: 'bestiary_werewolf', scale: 1.44, isBoss: true, taxonomy: 'Werewolf / Boss' } },
            { regex: /\bwerewolf\b/i, config: { templateKey: 'bestiary_werewolf', scale: 1.18, taxonomy: 'Werewolf / Lycanthrope' } },
            { regex: /\b(creeping|darting|unrelenting|shadow) horror\b|\bgrotesque\b/i, config: { templateKey: 'bestiary_horror', scale: 1.25, taxonomy: 'Horror / Abomination' } },
            { regex: /\bsilent watcher\b/i, config: { templateKey: 'bestiary_statue', modelTemplateKey: 'bestiary_gargoyle', scale: 1.35, taxonomy: 'Statue / Silent Watcher' } },
            { regex: /\b(lurking horror|oathwraith)\b|^(shadow|phantom|shade|wraith)$/i, config: { templateKey: 'bestiary_wraith', scale: 1.12, isFloating: true, weaponKey: null, _seedWeapons: null, taxonomy: 'Horror / Wraith' } },
            { regex: /\bvampire lord\b/i, config: { templateKey: 'char_male_priest', modelTemplateKey: 'bestiary_vampire', scale: 1.12, weaponKey: 'item_staff', taxonomy: 'Undead / Vampire Lord' } },
            { regex: /\bgorlim\b/i, config: { templateKey: 'char_male_ranger', scale: 1.0, weaponKey: 'ph_dagger', isBoss: true, taxonomy: 'Human / Traitor' } },
            { regex: /\bthuringwethil\b/i, config: { templateKey: 'bestiary_bat', scale: 1.25, isFloating: true, isBoss: true, taxonomy: 'Vampire Bat / Boss' } },
            { regex: /\bnameless\b/i, config: { templateKey: 'bestiary_horror', scale: 1.45, taxonomy: 'Nameless Thing' } },
            { regex: /\b(sauron|gorthaur)\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_sauron', scale: 1.85, weaponKey: 'ph_mace', isSauron: true, isBoss: true, tintHex: '#1c1917', emissiveHex: '#b45309', taxonomy: 'Maia / Dark Lord' } },
            { regex: /\b(easterling|ulfast|ulwarth|uldor|ulfang)\b/i, config: { templateKey: 'char_male_ranger', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'ph_shield', taxonomy: 'Human / Easterling' } },
            { regex: /\b(thrall|captive)\b/i, config: { templateKey: 'char_male_peasant', scale: 0.96, weaponKey: 'item_staff_branch', taxonomy: 'Human / Thrall' } },
            { regex: /\bbeleg\b/i, config: { templateKey: 'char_male_ranger', scale: 1.06, weaponKey: 'item_bow', isBoss: true, taxonomy: 'Elf / Hero (Beleg)' } },
            { regex: /\bmablung\b/i, config: { templateKey: 'char_male_guard', scale: 1.06, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', isBoss: true, taxonomy: 'Elf / Captain (Mablung)' } },
            { regex: /\b(luthien|idril|galadriel|arwen|nienor|haleth|melian|varda|yavanna|elbereth)\b/i, config: { templateKey: 'char_valkyrie', scale: 1.08, weaponKey: 'item_rune_blade', shieldKey: 'item_shield_raven', taxonomy: 'Hero / Shieldmaiden' } },
            { regex: /\b(maia|maiar|ainu|ainur|vala|valar|ulmo|aule|orome|manwe|tulkas|earendil)\b/i, config: { templateKey: 'char_valkyrie', _seedTemplates: ['char_male_guard', 'char_valkyrie'], scale: 1.22, isFloating: true, weaponKey: 'item_rune_blade', shieldKey: 'item_shield_raven', emissiveHex: '#fde047', taxonomy: 'Maia / Celestial' } },
            { regex: /\b(fingolfin|finrod|turin|tuor|beren|hurin|maedhros|ecthelion|glorfindel|gwindor|thingol|turgon|noldor|sindar|edain|haladin|feanor)\b/i, config: { templateKey: 'char_male_guard', scale: 1.05, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Hero / Armored Warrior' } }
        ]
    };

    REALM_MANIFESTS['frogcomposband'] = {
        baseGlyphProfile: 'angband',
        patterns: [
            { regex: /serpent of chaos/i, config: { templateKey: 'bestiary_dragon', scale: 1.90, isBoss: true, emissiveHex: '#a855f7', taxonomy: 'Chaos Dragon / Boss' } },
            { regex: /\b(cyberdemon|oremorj)\b/i, config: { templateKey: 'bestiary_balrog', scale: 1.70, weaponKey: 'ph_sledgehammer', isBoss: true, taxonomy: 'Cyberdemon / Boss' } },
            { regex: /\bcthulhu\b/i, config: { templateKey: 'bestiary_balrog', scale: 1.82, isBoss: true, taxonomy: 'Great Old One / Boss' } },
            { regex: /\b(behir|basilisk|chameleon|iguana|alligator|crocodile|salamander|newt|dinosaur|tyrannosaur|raptor|komodo|monitor|gecko|tuatara)\b/i, config: { templateKey: 'bestiary_lizard', scale: 1.08, taxonomy: 'Reptile / Amphibian' } }
        ]
    };

    REALM_MANIFESTS['hengband'] = {
        baseGlyphProfile: 'angband',
        patterns: [
            { regex: /混沌のサーペント|serpent of chaos/i, config: { templateKey: 'bestiary_dragon', scale: 1.90, isBoss: true, emissiveHex: '#a855f7', taxonomy: 'Chaos Dragon / Boss' } },
            { regex: /サイバーデーモン|\bcyberdemon\b/i, config: { templateKey: 'bestiary_balrog', scale: 1.65, weaponKey: 'ph_sledgehammer', isBoss: true, taxonomy: 'Cyberdemon / Boss' } },
            { regex: /デーモン|\bdemon\b/i, config: { templateKey: 'bestiary_imp', scale: 1.55, weaponKey: 'ph_sledgehammer', taxonomy: 'Demon' } },
            { regex: /サムライ|浪人|剣聖|ニンジャ|ヤクザ|\b(samurai|ronin|kensei|ninja|shinobi|yakuza)\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_samurai', scale: 1.02, weaponKey: 'ph_katana', taxonomy: 'Humanoid / Samurai' } },
            { regex: /八岐大蛇|\borochi\b/i, config: { templateKey: 'bestiary_dragon', scale: 1.85, isBoss: true, taxonomy: 'Great Serpent / Orochi' } },
            { regex: /酒呑童子|\bshuten\b/i, config: { templateKey: 'bestiary_ogre', scale: 1.50, weaponKey: 'ph_sledgehammer', tintHex: '#991b1b', isBoss: true, taxonomy: 'Oni / Shuten-douji' } },
            { regex: /鬼|\boni\b/i, config: { templateKey: 'bestiary_ogre', scale: 1.45, weaponKey: 'ph_sledgehammer', taxonomy: 'Oni / Ogre' } },
            { regex: /天狗|\btengu\b/i, config: { templateKey: 'bestiary_owl', modelTemplateKey: 'bestiary_tengu', scale: 1.20, isFloating: true, taxonomy: 'Avian / Tengu' } },
            { regex: /河童|\bkappa\b/i, config: { templateKey: 'obj_frog', scale: 1.05, taxonomy: 'Amphibian / Kappa' } },
            { regex: /九尾|\b(kitsune|nine-tailed)\b/i, config: { templateKey: 'bestiary_fox', modelTemplateKey: 'bestiary_kitsune', scale: 1.22, taxonomy: 'Canine / Kitsune' } },
            { regex: /子犬/, config: { templateKey: 'bestiary_shiba', scale: 0.78, taxonomy: 'Canine / Companion' } },
            { regex: /野良犬|番犬/, config: { templateKey: 'bestiary_husky', scale: 0.82, taxonomy: 'Canine / Dog' } },
            { regex: /犬|ハウンド|狼/, config: { templateKey: 'bestiary_wolf', scale: 1.0, taxonomy: 'Canine' } },
            { regex: /猫|虎|獅子|豹/, config: { templateKey: 'bestiary_lion', scale: 0.95, taxonomy: 'Feline' } },
            { regex: /熊|ベア/, config: { templateKey: 'bestiary_bear', scale: 1.12, taxonomy: 'Bear' } },
            { regex: /馬|ポニー|ユニコーン|一角獣/, config: { templateKey: 'bestiary_horse', scale: 1.05, taxonomy: 'Equine' } },
            { regex: /蟻|アリ/, config: { templateKey: 'bestiary_ant', scale: 0.88, taxonomy: 'Ant / Insectoid' } },
            { regex: /ムカデ|百足/, config: { templateKey: 'bestiary_centipede', scale: 0.92, taxonomy: 'Centipede' } },
            { regex: /甲虫|ビートル/, config: { templateKey: 'bestiary_beetle', scale: 0.92, taxonomy: 'Killer Beetle' } },
            { regex: /蜂|ハチ|蜻蛉|トンボ|蠅|ハエ/, config: { templateKey: 'obj_wasp', scale: 0.85, isFloating: true, taxonomy: 'Insect' } },
            { regex: /ワーム|イモムシ|蛆/, config: { templateKey: 'bestiary_worm_mass', scale: 1.0, taxonomy: 'Worm' } },
            { regex: /ヒドラ/, config: { templateKey: 'bestiary_hydra', scale: 1.28, taxonomy: 'Hydra' } },
            { regex: /ナーガ/, config: { templateKey: 'bestiary_naga', scale: 1.08, weaponKey: 'ph_saber', taxonomy: 'Naga' } },
            { regex: /コボルド/, config: { templateKey: 'bestiary_kobold', scale: 0.95, weaponKey: 'ph_dagger', taxonomy: 'Kobold' } },
            { regex: /イーク/, config: { templateKey: 'bestiary_goblin', scale: 0.76, weaponKey: 'ph_dagger', taxonomy: 'Yeek' } },
            { regex: /町人|農夫|酔っ払い|乞食|無頼漢|吟遊詩人/, config: { templateKey: 'char_male_peasant', scale: 0.98, taxonomy: 'Townsperson' } },
            { regex: /竜|ドラゴン|ワイアーム/, config: { templateKey: 'bestiary_dragon', scale: 1.35, useAsciiTint: true, taxonomy: 'Dragon' } },
            { regex: /蜘蛛/, config: { templateKey: 'obj_spider', scale: 0.95, taxonomy: 'Spider' } },
            { regex: /蛇|巳/, config: { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake' } },
            { regex: /蛙|ガマ/, config: { templateKey: 'obj_frog', scale: 0.95, taxonomy: 'Frog' } },
            { regex: /蝙蝠/, config: { templateKey: 'bestiary_bat', scale: 0.85, isFloating: true, taxonomy: 'Bat' } },
            { regex: /鳥|鷲|鷹|鴉|フクロウ/, config: { templateKey: 'bestiary_bird', scale: 0.92, isFloating: true, taxonomy: 'Bird' } },
            { regex: /骸骨|スケルトン/, config: { templateKey: 'bestiary_skeleton_warrior', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Skeleton' } },
            { regex: /ミイラ/, config: { templateKey: 'bestiary_zombie', modelTemplateKey: 'bestiary_mummy', scale: 1.02, taxonomy: 'Mummy' } },
            { regex: /ゾンビ|グール/, config: { templateKey: 'bestiary_zombie', scale: 1.0, taxonomy: 'Zombie' } },
            { regex: /リッチ/, config: { templateKey: 'bestiary_wraith', modelTemplateKey: 'bestiary_lich', scale: 1.12, isFloating: true, taxonomy: 'Lich' } },
            { regex: /幽霊|亡霊|レイス/, config: { templateKey: 'bestiary_wraith', scale: 1.08, isFloating: true, taxonomy: 'Wraith' } },
            { regex: /オーク/, config: { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' } },
            { regex: /ゴブリン/, config: { templateKey: 'bestiary_goblin', scale: 0.85, weaponKey: 'ph_dagger', taxonomy: 'Goblin' } },
            { regex: /トロル/, config: { templateKey: 'bestiary_troll', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Troll' } },
            { regex: /オーガ/, config: { templateKey: 'bestiary_ogre', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Ogre' } },
            { regex: /巨人|ジャイアント|サイクロプス|タイタン/, config: { templateKey: 'bestiary_cyclops', scale: 1.35, weaponKey: 'ph_sledgehammer', taxonomy: 'Giant' } },
            { regex: /ゴーレム|像/, config: { templateKey: 'bestiary_golem', scale: 1.15, taxonomy: 'Golem' } },
            { regex: /目|アイ|ビホルダー/, config: { templateKey: 'bestiary_eye', scale: 0.95, isFloating: true, taxonomy: 'Eye' } },
            { regex: /渦|ボルテックス|エレメンタル/, config: { templateKey: 'bestiary_vortex', scale: 0.95, isFloating: true, useAsciiTint: true, taxonomy: 'Vortex' } },
            { regex: /ゼリー|ウーズ|スライム|カビ|キノコ/, config: { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Ooze / Fungi' } },
            { regex: /盗賊|シーフ/, config: { templateKey: 'char_male_rogue', scale: 1.0, weaponKey: 'ph_dagger', taxonomy: 'Rogue' } },
            { regex: /魔道士|メイジ|魔法使い|プリースト|僧侶/, config: { templateKey: 'char_male_priest', scale: 1.0, weaponKey: 'ph_mace', taxonomy: 'Spellcaster' } },
            { regex: /ミミック|宝箱/, config: { templateKey: 'ph_chest', modelTemplateKey: 'bestiary_mimic', scale: 0.95, taxonomy: 'Chest / Mimic' } },
            { regex: /騎士|パラディン|戦士|ガード/, config: { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_wooden', taxonomy: 'Guard' } }
        ]
    };

    REALM_MANIFESTS['nethack'] = {
        baseGlyphProfile: 'nethack',
        patterns: [
            { regex: /\b(little dog|small dog|puppy)\b/i, config: { templateKey: 'bestiary_shiba', scale: 0.78, taxonomy: 'Canine / Companion' } },
            { regex: /\b(large dog|pit bull|hooray dog|\bdog\b)\b/i, config: { templateKey: 'bestiary_husky', scale: 1.02, taxonomy: 'Canine / Companion' } },
            { regex: /\b(dingo|coyote|jackal|fox)\b/i, config: { templateKey: 'bestiary_fox', scale: 0.88, taxonomy: 'Canine / Wild' } },
            { regex: /\b(winter wolf|winter wolf cub|warg|\bwolf\b)\b/i, config: { templateKey: 'bestiary_wolf', scale: 1.05, taxonomy: 'Canine / Wolf' } },
            { regex: /\b(hell hound pup|hell hound|cerberus)\b/i, config: { templateKey: 'bestiary_hellhound', scale: 1.15, emissiveHex: '#ff4500', taxonomy: 'Canine / Hellhound' } },
            { regex: /\b(kitten)\b/i, config: { templateKey: 'bestiary_lion', modelTemplateKey: 'bestiary_town_cat', scale: 0.34, taxonomy: 'Feline / Companion' } },
            { regex: /\b(housecat)\b/i, config: { templateKey: 'bestiary_lion', modelTemplateKey: 'bestiary_town_cat', scale: 0.42, taxonomy: 'Feline / Companion' } },
            { regex: /\b(large cat|jaguar|lynx|panther|tiger|leopard)\b/i, config: { templateKey: 'bestiary_lion', scale: 0.95, taxonomy: 'Feline / Big Cat' } },
            { regex: /\b(pony|horse|warhorse)\b/i, config: { templateKey: 'bestiary_horse', scale: 1.05, taxonomy: 'Equine / Steed' } },
            { regex: /\bunicorn\b/i, config: { templateKey: 'bestiary_horse', scale: 1.08, taxonomy: 'Equine / Unicorn' } },
            { regex: /wizard of yendor/i, config: { templateKey: 'char_male_priest', scale: 1.25, weaponKey: 'item_staff', isBoss: true, taxonomy: 'Human / Boss' } },
            { regex: /\b(shopkeeper|izchak)\b/i, config: { templateKey: 'char_male_peasant', scale: 1.02, taxonomy: 'Human / Shopkeeper' } },
            { regex: /\boracle\b/i, config: { templateKey: 'char_female_peasant', scale: 1.0, taxonomy: 'Human / Oracle' } },
            { regex: /\bpriestess\b/i, config: { templateKey: 'char_female_peasant', modelTemplateKey: 'bestiary_sorceress', gender: 'female', scale: 1.0, weaponKey: 'ph_mace', taxonomy: 'Human / Priestess' } },
            { regex: /\b(aligned priest|high priest|priest|monk|abbot|acolyte)\b/i, config: { templateKey: 'char_male_priest', scale: 1.02, weaponKey: 'ph_mace', taxonomy: 'Human / Cleric' } },
            { regex: /\b(watchman|watch captain|soldier|sergeant|lieutenant|captain|guard|mercenary|kop|keystone kop)\b/i, config: { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_wooden', taxonomy: 'Human / Guard' } },
            { regex: /\bnurse\b/i, config: { templateKey: 'char_female_peasant', scale: 0.98, taxonomy: 'Human / Healer' } },
            { regex: /\bmedusa\b/i, config: { templateKey: 'bestiary_naga', scale: 1.22, weaponKey: 'item_bow', isBoss: true, taxonomy: 'Monstrosity / Medusa' } },
            { regex: /\bvlad the impaler\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_vampire', scale: 1.15, weaponKey: 'item_rune_blade', isBoss: true, taxonomy: 'Undead / Vampire' } },
            { regex: /\bcroesus\b/i, config: { templateKey: 'char_male_peasant', scale: 1.12, weaponKey: 'ph_mace', isBoss: true, taxonomy: 'Human / Boss' } },
            { regex: /\b(grid bug|xan)\b/i, config: { templateKey: 'bestiary_beetle', scale: 0.76, tintHex: '#9333ea', emissiveHex: '#6b21a8', taxonomy: 'Insect / Grid Bug' } },
            { regex: /\b(killer bee|queen bee)\b/i, config: { templateKey: 'obj_wasp', scale: 0.85, isFloating: true, taxonomy: 'Insect / Bee' } },
            { regex: /\bpyrolisk\b/i, config: { templateKey: 'bestiary_cockatrice', scale: 0.94, emissiveHex: '#ea580c', isCockatrice: true, taxonomy: 'Reptile / Pyrolisk' } },
            { regex: /\b(cockatrice|chickatrice)\b/i, config: { templateKey: 'bestiary_cockatrice', scale: 0.92, tintHex: null, isCockatrice: true, taxonomy: 'Reptile / Petrifier' } },
            { regex: /\b(rust monster|disenchanter)\b/i, config: { templateKey: 'bestiary_scorpion', scale: 0.95, taxonomy: 'Monstrosity / Rust Monster' } },
            { regex: /\b(floating eye|freezing sphere|flaming sphere|shocking sphere|gas spore)\b/i, config: { templateKey: 'bestiary_eye', scale: 0.92, isFloating: true, taxonomy: 'Eye / Sphere' } },
            { regex: /\bgelatinous cube\b/i, config: { templateKey: 'env_gelatinous_cube', scale: 1.0, taxonomy: 'Ooze / Gelatinous Cube' } },
            { regex: /\b(acid blob|quivering blob|black pudding|brown pudding|green slime|gray ooze)\b/i, config: { templateKey: 'env_ooze_mound', scale: 1.05, useAsciiTint: true, taxonomy: 'Ooze / Blob' } },
            { regex: /\b(shrieker|violet fungus|\bmold\b)\b/i, config: { templateKey: 'env_fungi_cluster', scale: 0.92, useAsciiTint: true, taxonomy: 'Fungi / Plant' } },
            { regex: /\b(mind flayer|master mind flayer)\b/i, config: { templateKey: 'bestiary_mind_flayer', scale: 1.06, isFloating: true, weaponKey: 'item_staff', isMindFlayer: true, tintHex: '#581c87', taxonomy: 'Illithid / Mind Flayer' } },
            { regex: /\bleprechaun\b/i, config: { templateKey: 'bestiary_goblin', scale: 0.74, taxonomy: 'Fey / Leprechaun' } },
            { regex: /\bnymph\b/i, config: { templateKey: 'char_female_peasant', scale: 0.95, taxonomy: 'Fey / Nymph' } },
            { regex: /\b(xorn|umber hulk|zruty)\b/i, config: { templateKey: 'bestiary_golem', scale: 1.15, taxonomy: 'Earth / Burrower' } },
            { regex: /\bpiercer\b/i, config: { templateKey: 'ph_boulder', scaleY: 1.45, scaleXZ: 0.52, tintHex: '#78716c', taxonomy: 'Monstrosity / Piercer' } },
            { regex: /\b(trapper|lurker above)\b/i, config: { templateKey: 'env_ooze_mound', scaleY: 0.18, scaleXZ: 1.38, tintHex: '#57534e', taxonomy: 'Monstrosity / Lurker' } },
            { regex: /\b(long worm|baby long worm|purple worm|baby purple worm)\b/i, config: { templateKey: 'bestiary_worm_mass', scale: 1.15, taxonomy: 'Worm / Giant Worm' } },
            { regex: /\bcouatl\b/i, config: { templateKey: 'obj_snake', scale: 1.15, isFloating: true, taxonomy: 'Celestial / Couatl' } },
            { regex: /\bjabberwock\b/i, config: { templateKey: 'bestiary_dragon', scale: 1.35, taxonomy: 'Dragon / Jabberwock' } },
            { regex: /\b(angel|aleax|archon|ki-rin|planetar|solar|deva)\b/i, config: { templateKey: 'char_valkyrie', modelTemplateKey: 'bestiary_archangel', scale: 1.18, isFloating: true, taxonomy: 'Celestial / Angel' } },
            { regex: /\bquantum mechanic\b/i, config: { templateKey: 'char_male_priest', scale: 0.95, taxonomy: 'Human / Out-of-Place' } }
        ]
    };

    REALM_MANIFESTS['dcss'] = {
        baseGlyphProfile: 'dcss',
        patterns: [
            { regex: /\bsigmund\b/i, config: { templateKey: 'char_male_priest', scale: 1.05, weaponKey: 'item_spear', tintHex: '#312e81', isBoss: true, taxonomy: 'Human / Reaper Mage' } },
            { regex: /\bgrinder\b/i, config: { templateKey: 'bestiary_imp', scale: 0.88, tintHex: '#4c1d95', taxonomy: 'Demon / Imp' } },
            { regex: /\b(gnoll|crazy yiuf)\b/i, config: { templateKey: 'bestiary_gnoll', scale: 1.02, weaponKey: 'ph_axe', shieldKey: 'item_shield_wooden', taxonomy: 'Gnoll' } },
            { regex: /\b(ijyb|robin|goblin)\b/i, config: { templateKey: 'bestiary_goblin', scale: 0.82, weaponKey: 'ph_dagger', taxonomy: 'Goblin' } },
            { regex: /\bhobgoblin\b/i, config: { templateKey: 'bestiary_hobgoblin', scale: 0.98, weaponKey: 'item_greatclub', taxonomy: 'Hobgoblin' } },
            { regex: /\b(kobold|sonja|pikel)\b/i, config: { templateKey: 'bestiary_kobold', scale: 0.88, weaponKey: 'ph_dagger', taxonomy: 'Kobold' } },
            { regex: /\b(adder|ball python|water moccasin|black mamba|anaconda|sea snake|shock serpent|guardian serpent)\b/i, config: { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake' } },
            { regex: /\b(hydra|lernaean hydra)\b/i, config: { templateKey: 'bestiary_hydra', scale: 1.32, taxonomy: 'Hydra' } },
            { regex: /\b(ooze|jelly|slime creature|acid blob|azure jelly|dissolution|royal jelly)\b/i, config: { templateKey: 'env_ooze_mound', scale: 1.0, useAsciiTint: true, taxonomy: 'Ooze / Slime' } },
            { regex: /\b(giant eyeball|shining eye|eye of devastation|great orb of eyes|golden eye|floating eye|eye of draining)\b/i, config: { templateKey: 'bestiary_eye', scale: 1.05, isFloating: true, taxonomy: 'Eye' } },
            { regex: /\b(draconian|bai suzhen|tiamat)\b/i, config: { templateKey: 'bestiary_lizardfolk', scale: 1.12, weaponKey: 'item_spear', shieldKey: 'item_shield_wooden', taxonomy: 'Draconian' } },
            { regex: /\b(spriggan|boggart|the enchantress|agnes)\b/i, config: { templateKey: 'bestiary_goblin', scale: 0.72, weaponKey: 'ph_dagger', taxonomy: 'Fey / Spriggan' } },
            { regex: /\bdeep elf\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_dark_elf', scale: 1.0, weaponKey: 'item_bow', taxonomy: 'Elf / Deep Elf' } },
            { regex: /\b(merfolk|siren|ilsuiw)\b/i, config: { templateKey: 'bestiary_naga', scale: 1.08, weaponKey: 'item_spear', taxonomy: 'Aquatic / Merfolk' } },
            { regex: /\b(tengu|sojobo)\b/i, config: { templateKey: 'bestiary_owl', modelTemplateKey: 'bestiary_tengu', scale: 1.15, isFloating: true, taxonomy: 'Avian / Tengu' } },
            { regex: /\b(minotaur|asterion)\b/i, config: { templateKey: 'bestiary_minotaur', scale: 1.32, weaponKey: 'ph_axe', taxonomy: 'Monstrosity / Minotaur' } },
            { regex: /\b(centaur|yaktaur|nessos)\b/i, config: { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Hybrid / Centaur' } },
            { regex: /\b(octopode|kraken)\b/i, config: { templateKey: 'bestiary_kraken', scale: 1.35, isFloating: true, taxonomy: 'Aquatic / Cephalopod' } },
            { regex: /\borb guardian\b/i, config: { templateKey: 'bestiary_guardian', modelTemplateKey: 'bestiary_orb_guardian', scale: 1.25, weaponKey: 'ph_sledgehammer', taxonomy: 'Construct / Guardian' } },
            { regex: /\b(pandemonium lord|cerebov|lom lobon|mnoleg|gloorx vloq)\b/i, config: { templateKey: 'bestiary_balrog', modelTemplateKey: 'bestiary_pan_lord', scale: 1.55, weaponKey: 'ph_sledgehammer', isBoss: true, taxonomy: 'Demon / Pandemonium Lord' } },
            { regex: /\b(executioner|pandemonium lord|tzitzimitl|balrug|hellion|tormentor|cacodemon|neqoxec|brimstone fiend|ice fiend|cerebov|lom lobon|mnoleg|gloorx vloq|asmodeus|ereskigal|dispater|antaeus)\b/i, config: { templateKey: 'bestiary_balrog', scale: 1.48, weaponKey: 'ph_sledgehammer', taxonomy: 'Demon / Fiend' } },
            { regex: /\b(boulder beetle|boring beetle|radroach)\b/i, config: { templateKey: 'bestiary_beetle', scale: 1.05, taxonomy: 'Insect / Beetle' } },
            { regex: /\b(cane toad|blink frog|giant frog|bullfrog|prince ribbit)\b/i, config: { templateKey: 'obj_frog', scale: 0.98, taxonomy: 'Amphibian / Frog' } },
            { regex: /\b(fungus|wandering mushroom|spore|deathcap|ballistomycete)\b/i, config: { templateKey: 'env_fungi_cluster', scale: 0.95, useAsciiTint: true, taxonomy: 'Fungi / Mushroom' } },
            { regex: /\b(plant|bush|oklob plant|briar patch|thorn hunter|shambling mangrove)\b/i, config: { templateKey: 'env_tanglethorn', scale: 0.95, taxonomy: 'Flora / Plant' } }
        ]
    };

    REALM_MANIFESTS['brogue'] = {
        baseGlyphProfile: 'brogue',
        patterns: [
            { regex: /\bdar priestess\b/i, config: { templateKey: 'char_female_ranger', modelTemplateKey: 'bestiary_sorceress', gender: 'female', scale: 1.0, weaponKey: 'item_staff', taxonomy: 'Humanoid / Dar Priestess' } },
            { regex: /\b(dar blademaster|dar battlemage)\b/i, config: { templateKey: 'char_male_ranger', scale: 1.0, weaponKey: 'ph_saber', taxonomy: 'Humanoid / Dar' } },
            { regex: /\b(bloat|pit bloat)\b/i, config: { templateKey: 'bestiary_quylthulg', scale: 0.96, isFloating: true, tintHex: '#84cc16', emissiveHex: '#a3e635', taxonomy: 'Aberration / Bloat' } },
            { regex: /\b(pink jelly|acid mound)\b/i, config: { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Ooze / Jelly' } },
            { regex: /\b(goblin|goblin conjurer|goblin mystic|goblin warlord)\b/i, config: { templateKey: 'bestiary_goblin', scale: 0.85, weaponKey: 'item_spear', taxonomy: 'Goblin' } },
            { regex: /\b(goblin totem|ogre totem|arrow turret|flame turret|spark turret|dart turret|sentinel|guardian)\b/i, config: { templateKey: 'bestiary_statue', scale: 1.15, taxonomy: 'Construct / Totem' } },
            { regex: /\bmonkey\b/i, config: { templateKey: 'bestiary_puglin', scale: 0.72, taxonomy: 'Beast / Monkey' } },
            { regex: /\btentacle horror\b/i, config: { templateKey: 'bestiary_horror', modelTemplateKey: 'bestiary_tentacle_horror', scale: 1.32, taxonomy: 'Aberration / Horror' } },
            { regex: /\bunderworm\b/i, config: { templateKey: 'bestiary_worm_mass', scale: 1.18, taxonomy: 'Worm / Underworm' } },
            { regex: /\bkraken\b/i, config: { templateKey: 'bestiary_kraken', scale: 1.35, isFloating: true, taxonomy: 'Aquatic / Kraken' } },
            { regex: /\b(eel|bog monster)\b/i, config: { templateKey: 'bestiary_aquatic', scale: 1.22, isFloating: true, taxonomy: 'Aquatic Horror' } },
            { regex: /\bspectral blade\b/i, config: { templateKey: 'item_greatsword', scale: 1.12, isFloating: true, taxonomy: 'Animated Weapon' } },
            { regex: /\b(wisp|will-o-the-wisp)\b/i, config: { templateKey: 'bestiary_vortex', scale: 0.82, isFloating: true, emissiveHex: '#ff6b00', taxonomy: 'Elemental / Wisp' } },
            { regex: /\bpixie\b/i, config: { templateKey: 'char_female_peasant', scale: 0.65, isFloating: true, taxonomy: 'Fey / Pixie' } },
            { regex: /\bwarden of yendor\b/i, config: { templateKey: 'bestiary_guardian', scale: 1.38, weaponKey: 'ph_axe', isBoss: true, taxonomy: 'Construct / Boss' } },
            { regex: /\bphylactery\b/i, config: { templateKey: 'ph_crystal', scale: 0.95, taxonomy: 'Relic / Phylactery' } }
        ]
    };

    REALM_MANIFESTS['rogue'] = {
        baseGlyphProfile: 'rogue',
        patterns: [
            { regex: /\baquator\b/i, config: { templateKey: 'bestiary_aquatic', scale: 1.0, taxonomy: 'Aquatic / Rust Beast' } },
            { regex: /\bbat\b/i, config: { templateKey: 'bestiary_bat', scale: 0.82, isFloating: true, taxonomy: 'Bat' } },
            { regex: /\bcentaur\b/i, config: { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Hybrid / Centaur' } },
            { regex: /\bdragon\b/i, config: { templateKey: 'bestiary_dragon', scale: 1.55, taxonomy: 'Dragon' } },
            { regex: /\bemu\b/i, config: { templateKey: 'bestiary_stork', scale: 1.05, taxonomy: 'Avian / Emu' } },
            { regex: /\bvenus flytrap\b/i, config: { templateKey: 'env_tanglethorn', scale: 1.02, taxonomy: 'Flora / Flytrap' } },
            { regex: /\bgriffin\b/i, config: { templateKey: 'bestiary_owl', scale: 1.25, isFloating: true, taxonomy: 'Hybrid / Griffin' } },
            { regex: /\bhobgoblin\b/i, config: { templateKey: 'bestiary_hobgoblin', scale: 0.98, weaponKey: 'item_greatclub', taxonomy: 'Hobgoblin' } },
            { regex: /\bice monster\b/i, config: { templateKey: 'bestiary_frost_construct', scale: 1.12, emissiveHex: '#38bdf8', taxonomy: 'Construct / Ice Monster' } },
            { regex: /\bjabberwock\b/i, config: { templateKey: 'bestiary_dragon', scale: 1.38, taxonomy: 'Dragon / Jabberwock' } },
            { regex: /\bkestrel\b/i, config: { templateKey: 'bestiary_bird', scale: 0.82, isFloating: true, tintHex: '#5c4636', isRaptor: true, taxonomy: 'Avian / Falcon' } },
            { regex: /\bleprechaun\b/i, config: { templateKey: 'bestiary_goblin', scale: 0.72, taxonomy: 'Fey / Leprechaun' } },
            { regex: /\bmedusa\b/i, config: { templateKey: 'bestiary_naga', scale: 1.18, weaponKey: 'item_bow', taxonomy: 'Monstrosity / Medusa' } },
            { regex: /\bnymph\b/i, config: { templateKey: 'char_female_peasant', scale: 0.95, taxonomy: 'Fey / Nymph' } },
            { regex: /\borc\b/i, config: { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' } },
            { regex: /\bphantom\b/i, config: { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, taxonomy: 'Undead / Phantom' } },
            { regex: /\bquagga\b/i, config: { templateKey: 'bestiary_horse', scale: 1.02, taxonomy: 'Equine / Quagga' } },
            { regex: /\b(rattlesnake|snake)\b/i, config: { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake' } },
            { regex: /\btroll\b/i, config: { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' } },
            { regex: /\b(black unicorn|unicorn)\b/i, config: { templateKey: 'bestiary_horse', scale: 1.08, taxonomy: 'Equine / Unicorn' } },
            { regex: /\bvampire\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_vampire', scale: 1.08, weaponKey: 'item_rune_blade', taxonomy: 'Undead / Vampire' } },
            { regex: /\bwraith\b/i, config: { templateKey: 'bestiary_wraith', scale: 1.10, isFloating: true, taxonomy: 'Undead / Wraith' } },
            { regex: /\bxeroc\b/i, config: { templateKey: 'ph_chest', modelTemplateKey: 'bestiary_mimic', scale: 0.95, taxonomy: 'Mimic / Xeroc' } },
            { regex: /\byeti\b/i, config: { templateKey: 'bestiary_yeti', scale: 1.22, taxonomy: 'Beast / Yeti' } },
            { regex: /\bzombie\b/i, config: { templateKey: 'bestiary_zombie', scale: 1.0, taxonomy: 'Undead / Zombie' } }
        ]
    };

    REALM_MANIFESTS['angband'] = {
        baseGlyphProfile: 'angband',
        patterns: [
            { regex: /\bmorgoth\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_morgoth', scale: 2.35, weaponKey: 'ph_sledgehammer', isMorgoth: true, isTitan: true, isBoss: true, tintHex: '#18181b', emissiveHex: '#450a0a', taxonomy: 'Dark Valar / Crowned Titan' } },
            { regex: /\bsauron\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_sauron', scale: 1.85, weaponKey: 'ph_mace', isSauron: true, isBoss: true, tintHex: '#1c1917', emissiveHex: '#b45309', taxonomy: 'Maia / Dark Lord' } },
            { regex: /\b(gothmog|lungorthin|balrogs?|great cthulhu|cthulhu|kronos)\b/i, config: { templateKey: 'bestiary_balrog', scale: 1.85, weaponKey: 'ph_sledgehammer', isBalrog: true, isWingedFlame: true, isBoss: true, emissiveHex: '#ff3b00', taxonomy: 'Balrog / Arch-Fiend' } },
            { regex: /\bwitch[- ]?king\b/i, config: { templateKey: 'bestiary_wraith', modelTemplateKey: 'bestiary_witch_king', scale: 1.48, weaponKey: 'item_longsword', isBoss: true, isFloating: true, emissiveHex: '#6366f1', taxonomy: 'Undead / Ringwraith King' } },
            { regex: /\boberon\b/i, config: { templateKey: 'char_male_guard', scale: 1.45, weaponKey: 'item_rune_blade', isBoss: true, emissiveHex: '#f59e0b', taxonomy: 'Amber King / Boss' } },
            { regex: /\b(ungoliant|shelob)\b/i, config: { templateKey: 'obj_spider', scale: 1.80, isBoss: true, taxonomy: 'Great Spider / Boss' } },
            { regex: /\btitans?\b/i, config: { templateKey: 'bestiary_ogre', scale: 1.75, weaponKey: 'ph_sledgehammer', isBoss: true, taxonomy: 'Greater Titan' } },
            { regex: /\b(glaurung|ancalagon|smaug|scatha|tiamat)\b/i, config: { templateKey: 'bestiary_dragon', scale: 1.85, isBoss: true, useAsciiTint: true, taxonomy: 'Great Dragon / Boss' } },
            { regex: /\b(fang|grip)\b/i, config: { templateKey: 'bestiary_husky', scale: 0.96, taxonomy: 'Canine / Hound' } },
            { regex: /\bfarmer maggot\b(?!.*\b(fang|grip|dog|hound)\b)/i, config: { templateKey: 'char_male_peasant_bearded', scaleY: 0.78, scaleXZ: 1.05, weaponKey: 'item_staff_branch', taxonomy: 'Townsperson' } },
            { regex: /\b(smeagol|gollum)\b/i, config: { templateKey: 'bestiary_puglin', scale: 0.72, tintHex: '#64748b', taxonomy: 'Hobbit / Wretch' } },
            { regex: /\b(mim|ibun|khim|fundin)\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_dwarf', scale: 1.0, weaponKey: 'ph_axe', shieldKey: 'ph_shield', taxonomy: 'Dwarf / Unique' } },
            { regex: /\b(saruman|grima|wormtongue)\b/i, config: { templateKey: 'char_male_priest', scale: 1.05, weaponKey: 'item_staff', isBoss: true, taxonomy: 'Wizard / Istari' } },
            { regex: /\bfangorn\b/i, config: { templateKey: 'bestiary_treeman', scale: 1.48, isBoss: true, taxonomy: 'Flora / Ent' } },
            { regex: /\btarrasque\b/i, config: { templateKey: 'bestiary_lizard', scale: 1.65, isBoss: true, taxonomy: 'Monstrosity / Tarrasque' } },
            { regex: /\b(feanorian|maeglin|easterling|brodda|ulfast|ulwarth|uldor|ulfang|lorgan|castamir|sangahyando|angamaite|harowen|ar-pharazon|dunadan|gallant)\b|(?!.*\btroll\b)\bblackguard\b/i, config: { templateKey: 'char_male_guard', scale: 1.04, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Humanoid / Warrior' } },
            { regex: /\bbullroarer\b/i, config: { templateKey: 'char_male_rogue', scaleY: 0.72, scaleXZ: 0.90, weaponKey: 'ph_dagger', isBoss: true, taxonomy: 'Hobbit / Unique' } },
            { regex: /\b(golfimbul|bolg|azog|ugluk|grishnakh|shagrat|gorbag|lugdush|mauhur)\b/i, config: { templateKey: 'bestiary_orc', scale: 1.18, weaponKey: 'ph_saber', shieldKey: 'item_shield_wooden', isBoss: true, taxonomy: 'Orc Captain / Unique' } },
            { regex: /\b(bert|bill|tom)\b.*troll/i, config: { templateKey: 'bestiary_troll', scale: 1.38, weaponKey: 'item_greatclub', isBoss: true, taxonomy: 'Stone Troll / Unique' } }
        ]
    };

    REALM_MANIFESTS['ryod'] = {
        baseGlyphProfile: 'ryod',
        patterns: [
            { regex: /\bxylora\b|mycelial matriarch/i, config: { templateKey: 'env_fungi_cluster', scale: 1.85, isBoss: true, emissiveHex: '#22d3ee', taxonomy: 'Fungi / Boss' } },
            { regex: /\bpreceptor malakor\b/i, config: { templateKey: 'char_male_priest', scale: 1.35, weaponKey: 'ph_mace', tintHex: '#312e81', emissiveHex: '#7c3aed', isBoss: true, taxonomy: 'Fallen Preceptor / Boss' } },
            { regex: /\bdread-knight morvath\b/i, config: { templateKey: 'char_male_guard', scale: 1.30, weaponKey: 'item_greatsword', shieldKey: 'item_shield_raven', tintHex: '#18181b', isBoss: true, taxonomy: 'Dread-Knight / Boss' } },
            { regex: /\b(warden kaelor|vault sentinel)\b/i, config: { templateKey: 'char_male_guard', scale: 1.12, weaponKey: 'item_spear', shieldKey: 'item_shield_raven', taxonomy: 'Human / Sentinel' } },
            { regex: /\bvalkyrie shield-sister\b/i, config: { templateKey: 'char_valkyrie', scale: 1.08, weaponKey: 'item_spear', shieldKey: 'item_shield_raven', taxonomy: 'Human / Shieldmaiden' } },
            { regex: /\bcountess carmilla\b/i, config: { templateKey: 'char_female_ranger', modelTemplateKey: 'bestiary_vampire', scale: 1.14, weaponKey: 'item_rune_blade', tintHex: '#4c0519', emissiveHex: '#dc2626', isBoss: true, taxonomy: 'Vampire / Boss' } },
            { regex: /\bossuary colossus\b/i, config: { templateKey: 'bestiary_skeleton_knight', scale: 1.55, weaponKey: 'ph_sledgehammer', isBoss: true, taxonomy: 'Undead / Colossus' } },
            { regex: /\b(hierophant vespera|arch-warden valerius)\b/i, config: { templateKey: 'bestiary_wraith', modelTemplateKey: 'bestiary_lich', scale: 1.38, isFloating: true, weaponKey: 'item_staff', emissiveHex: '#a855f7', isBoss: true, taxonomy: 'Arch-Lich / Boss' } },
            { regex: /\bshogun kagutsuchi\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_samurai', scale: 1.35, weaponKey: 'ph_katana', emissiveHex: '#ff4500', isBoss: true, taxonomy: 'Shogun / Boss' } },
            { regex: /\bshadow shogun\b/i, config: { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_samurai', scale: 1.24, weaponKey: 'ph_katana', tintHex: '#18181b', taxonomy: 'Samurai / Shogun' } },
            { regex: /\bshadow-captain hanzo\b/i, config: { templateKey: 'char_male_rogue', scale: 1.08, weaponKey: 'ph_katana', taxonomy: 'Shinobi / Captain' } },
            { regex: /\b(general ibaraki|crimson oni warlord)\b/i, config: { templateKey: 'bestiary_ogre', scale: 1.48, weaponKey: 'ph_sledgehammer', tintHex: '#991b1b', isBoss: true, taxonomy: 'Oni / Warlord' } },
            { regex: /\b(aether-warden solaris|orb guardian)\b/i, config: { templateKey: 'bestiary_frost_construct', modelTemplateKey: 'bestiary_orb_guardian', scale: 1.35, emissiveHex: '#c084fc', isBoss: true, taxonomy: 'Construct / Aether Guardian' } },
            { regex: /\b(arch-automaton omega|compliance golem|forgemaster talos)\b/i, config: { templateKey: 'bestiary_golem', scale: 1.42, isBoss: true, taxonomy: 'Construct / Automaton' } },
            { regex: /\b(calibrated turret|flame turret)\b/i, config: { templateKey: 'bestiary_statue', scale: 1.15, emissiveHex: '#f97316', taxonomy: 'Construct / Turret' } },
            { regex: /\bclockwork scarab\b/i, config: { templateKey: 'bestiary_beetle', scale: 0.90, tintHex: '#d97706', taxonomy: 'Construct / Scarab' } },
            { regex: /\bdraugluin\b/i, config: { templateKey: 'bestiary_werewolf', scale: 1.44, isBoss: true, taxonomy: 'Werewolf / Boss' } },
            { regex: /\b(gothmog|balrog of shadow|malphas)\b/i, config: { templateKey: 'bestiary_balrog', scale: 1.68, weaponKey: 'ph_sledgehammer', isBalrog: true, isBoss: true, emissiveHex: '#ff3b00', taxonomy: 'Balrog / Arch-Fiend' } },
            { regex: /\bsub-section chief grik\b/i, config: { templateKey: 'bestiary_imp', scale: 0.92, taxonomy: 'Minor Demon / Clerk' } },
            { regex: /\bactuary vex\b/i, config: { templateKey: 'bestiary_mind_flayer', scale: 1.12, isFloating: true, weaponKey: 'item_staff', tintHex: '#581c87', taxonomy: 'Illithid / Actuary' } },
            { regex: /\btax-collector grimsby\b/i, config: { templateKey: 'bestiary_goblin', scale: 0.85, weaponKey: 'item_bow', taxonomy: 'Gnome / Bailiff' } },
            { regex: /\bsigmund\b/i, config: { templateKey: 'char_male_priest', scale: 1.05, weaponKey: 'item_spear', tintHex: '#312e81', isBoss: true, taxonomy: 'Human / Reaper Mage' } },
            { regex: /\bold man willow\b/i, config: { templateKey: 'bestiary_treeman', scale: 1.45, isBoss: true, taxonomy: 'Flora / Treant' } }
        ]
    };

    // ---------------------------------------------------------------------------
    // 4. Isolated Realm Glyph Tables (Tier 3)
    // ---------------------------------------------------------------------------
    const REALM_GLYPH_TABLES = Object.create(null);

    REALM_GLYPH_TABLES['angband'] = {
        '@': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Adventurer / Hero' },
        'A': { templateKey: 'char_male_guard', modelTemplateKey: 'bestiary_archangel', _seedTemplates: ['char_male_guard', 'char_valkyrie'], scale: 1.22, isFloating: true, weaponKey: 'item_rune_blade', shieldKey: 'item_shield_raven', emissiveHex: '#fde047', taxonomy: 'Ainu / Radiant Archon' },
        'a': { templateKey: 'bestiary_ant', scale: 0.88, taxonomy: 'Ant / Insectoid' },
        'b': { templateKey: 'bestiary_bat', scale: 0.85, isFloating: true, taxonomy: 'Bat' },
        'B': { templateKey: 'bestiary_bird', scale: 0.92, isFloating: true, tintHex: '#5c4636', isRaptor: true, taxonomy: 'Bird' },
        'c': { templateKey: 'bestiary_centipede', scale: 0.92, taxonomy: 'Centipede' },
        'C': { templateKey: 'bestiary_husky', scale: 1.0, taxonomy: 'Canine / Hound' },
        'd': { templateKey: 'bestiary_dragon', scale: 1.15, useAsciiTint: true, taxonomy: 'Young Dragon' },
        'D': { templateKey: 'bestiary_dragon', scale: 1.55, useAsciiTint: true, taxonomy: 'Ancient Dragon' },
        'e': { templateKey: 'bestiary_eye', scale: 0.92, isFloating: true, taxonomy: 'Floating Eye' },
        'E': { templateKey: 'bestiary_vortex', scale: 1.15, isFloating: true, useAsciiTint: true, taxonomy: 'Elemental / Stalker' },
        'f': { templateKey: 'bestiary_lion', scale: 0.85, taxonomy: 'Feline' },
        'F': { templateKey: 'obj_wasp', scale: 0.85, isFloating: true, taxonomy: 'Dragon Fly / Insect' },
        'g': { templateKey: 'bestiary_golem', scale: 1.15, taxonomy: 'Golem (Construct)' },
        'G': { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, taxonomy: 'Ghost (Undead)' },
        'h': { templateKey: 'bestiary_hobgoblin', scale: 0.98, weaponKey: 'item_greatclub', taxonomy: 'Humanoid' },
        'H': { templateKey: 'bestiary_guardian', scale: 1.25, weaponKey: 'ph_axe', taxonomy: 'Hybrid Beast' },
        'i': { templateKey: 'env_ooze_mound', scale: 0.85, useAsciiTint: true, taxonomy: 'Icky Thing / Ooze' },
        'I': { templateKey: 'obj_wasp', scale: 0.85, isFloating: true, taxonomy: 'Insect' },
        'j': { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Jelly / Ooze' },
        'J': { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake / Serpent' },
        'k': { templateKey: 'bestiary_kobold', scale: 0.95, weaponKey: 'ph_dagger', taxonomy: 'Kobold' },
        'K': { templateKey: 'bestiary_beetle', scale: 0.92, taxonomy: 'Killer Beetle' },
        'l': { templateKey: 'bestiary_aquatic', scale: 0.98, isFloating: true, taxonomy: 'Aquatic Creature' },
        'L': { templateKey: 'bestiary_wraith', modelTemplateKey: 'bestiary_lich', scale: 1.10, isFloating: true, weaponKey: 'item_staff', taxonomy: 'Lich (Undead)' },
        'm': { templateKey: 'env_fungi_cluster', scale: 0.92, useAsciiTint: true, taxonomy: 'Mold / Fungi' },
        'M': { templateKey: 'bestiary_hydra', scale: 1.28, taxonomy: 'Multi-Headed Hydra' },
        'n': { templateKey: 'bestiary_naga', scale: 1.08, weaponKey: 'ph_saber', taxonomy: 'Naga' },
        'N': { templateKey: 'bestiary_balrog', scale: 1.35, taxonomy: 'Demon / Nexus' },
        'o': { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' },
        'O': { templateKey: 'bestiary_ogre', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Ogre' },
        'p': { templateKey: 'char_male_ranger', scale: 1.0, weaponKey: 'item_longsword', taxonomy: 'Human' },
        'P': { templateKey: 'bestiary_cyclops', scale: 1.35, weaponKey: 'ph_sledgehammer', taxonomy: 'Giant' },
        'q': { templateKey: 'bestiary_bear', scale: 1.05, _seedTemplates: ['bestiary_bear', 'bestiary_lion', 'bestiary_horse'], taxonomy: 'Quadruped Beast' },
        'Q': { templateKey: 'bestiary_quylthulg', scale: 0.95, useAsciiTint: true, taxonomy: 'Quylthulg' },
        'r': { templateKey: 'ph_street_rat', scale: 1.0, taxonomy: 'Rodent' },
        'R': { templateKey: 'bestiary_lizard', scale: 0.95, taxonomy: 'Reptile / Amphibian' },
        's': { templateKey: 'bestiary_skeleton_warrior', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Skeleton (Undead)' },
        'S': { templateKey: 'obj_spider', scale: 0.95, taxonomy: 'Spider / Arachnid' },
        't': { templateKey: 'char_male_peasant', scale: 0.98, _tunicPalette: ['#7a684d', '#4d5d6b', '#5a6b4c', '#6e4f47', '#63566e'], taxonomy: 'Townsperson' },
        'T': { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' },
        'u': { templateKey: 'bestiary_imp', scale: 0.88, taxonomy: 'Minor Demon' },
        'U': { templateKey: 'bestiary_balrog', scale: 1.48, weaponKey: 'ph_sledgehammer', taxonomy: 'Major Demon' },
        'v': { templateKey: 'bestiary_vortex', scale: 0.95, isFloating: true, useAsciiTint: true, taxonomy: 'Elemental Vortex' },
        'V': { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_vampire', scale: 1.08, weaponKey: 'item_rune_blade', taxonomy: 'Vampire (Undead)' },
        'w': { templateKey: 'bestiary_worm_mass', scale: 1.0, useAsciiTint: true, taxonomy: 'Worm / Crawler' },
        'W': { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, weaponKey: 'item_rune_blade', taxonomy: 'Wight / Wraith (Undead)' },
        'x': { templateKey: 'bestiary_golem', scale: 1.18, taxonomy: 'Xorn / Umber Hulk' },
        'X': { templateKey: 'bestiary_imp', scale: 1.15, taxonomy: 'Extradimensional' },
        'y': { templateKey: 'bestiary_goblin', scale: 0.76, weaponKey: 'ph_dagger', taxonomy: 'Yeek' },
        'Y': { templateKey: 'bestiary_yeti', scale: 1.15, taxonomy: 'Yeti / Ape' },
        'z': { templateKey: 'bestiary_zombie', scale: 1.02, taxonomy: 'Zombie (Undead)' },
        'Z': { templateKey: 'bestiary_wolf', scale: 1.12, useAsciiTint: true, taxonomy: 'Zephyr Hound' },
        ',': { templateKey: 'env_fungi_cluster', scale: 0.92, useAsciiTint: true, taxonomy: 'Mushroom Patch' },
        '$': { templateKey: 'item_gold', scale: 1.0, taxonomy: 'Creeping Coins' },
        '!': { templateKey: 'ph_potion_flask', scale: 1.0, taxonomy: 'Potion Mimic' },
        '?': { templateKey: 'item_scroll', scale: 1.0, taxonomy: 'Scroll Mimic' },
        '=': { templateKey: 'item_ring', scale: 0.95, taxonomy: 'Ring Mimic' },
        '~': { templateKey: 'ph_chest', scale: 0.95, taxonomy: 'Chest Mimic' },
        '/': { templateKey: 'ph_sledgehammer', scale: 1.15, isFloating: true, floatHeight: 0.35, taxonomy: 'Animated Weapon' },
        '|': { templateKey: 'item_greatsword', scale: 1.15, isFloating: true, floatHeight: 0.35, taxonomy: 'Animated Blade' },
        '*': { templateKey: 'bestiary_vortex', scale: 0.88, isFloating: true, useAsciiTint: true, taxonomy: 'Light / Vortex' },
        '#': { templateKey: 'bestiary_treeman', scale: 1.25, taxonomy: 'Tree / Living Obstacle' },
        '%': { templateKey: 'env_ooze_mound', scale: 0.92, useAsciiTint: true, taxonomy: 'Ooze / Carrion' },
        '(': { templateKey: 'item_plate_armor', scale: 1.0, taxonomy: 'Cloak / Armor Mimic' },
        '[': { templateKey: 'item_plate_armor', scale: 1.0, taxonomy: 'Armor Mimic' },
        ']': { templateKey: 'item_plate_armor', scale: 0.90, taxonomy: 'Armor Mimic' },
        '\\': { templateKey: 'ph_sledgehammer', scale: 1.10, isFloating: true, floatHeight: 0.35, taxonomy: 'Polearm Mimic' },
        '{': { templateKey: 'bestiary_dragon', scale: 1.25, taxonomy: 'Scaled Beast' },
        '}': { templateKey: 'item_scroll', scale: 0.95, taxonomy: 'Relic Mimic' },
        '.': { templateKey: 'bestiary_worm_mass', scale: 0.85, taxonomy: 'Creeping Mass' },
        '>': { templateKey: 'ph_boulder', scale: 0.95, taxonomy: 'Living Rock' },
        '<': { templateKey: 'ph_boulder', scale: 0.95, taxonomy: 'Living Rock' },
        ';': { templateKey: 'item_staff', scale: 1.0, isFloating: true, taxonomy: 'Glyph / Trap Mimic' },
        ':': { templateKey: 'ph_boulder', scale: 0.95, taxonomy: 'Living Stone' },
        "'": { templateKey: 'ph_chest', scale: 0.95, taxonomy: 'Door Mimic' },
        '"': { templateKey: 'item_scroll', scale: 0.95, taxonomy: 'Amulet Mimic' },
        '-': { templateKey: 'item_wand', scale: 1.0, isFloating: true, taxonomy: 'Wand / Rod Mimic' },
        ')': { templateKey: 'item_greatsword', scale: 1.10, isFloating: true, floatHeight: 0.35, taxonomy: 'Weapon Mimic' },
        '7': { templateKey: 'ph_chest', scale: 1.05, taxonomy: 'Shop / Stall Mimic' },
        '&': { templateKey: 'ph_chest', scale: 0.95, taxonomy: 'Chest Mimic' },
        '+': { templateKey: 'ph_chest', scale: 0.95, taxonomy: 'Door Mimic' }
    };

    REALM_GLYPH_TABLES['silq'] = {
        '@': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Hero / Armored Warrior' },
        'A': { templateKey: 'char_valkyrie', _seedTemplates: ['char_male_guard', 'char_valkyrie'], scale: 1.22, isFloating: true, weaponKey: 'item_rune_blade', shieldKey: 'item_shield_raven', emissiveHex: '#fde047', taxonomy: 'Maia / Celestial' },
        'b': { templateKey: 'bestiary_bat', scale: 0.85, isFloating: true, taxonomy: 'Bat' },
        'c': { templateKey: 'bestiary_centipede', scale: 0.92, taxonomy: 'Centipede' },
        'C': { templateKey: 'bestiary_wolf', scale: 1.05, taxonomy: 'Canine / Wolf / Hound' },
        'd': { templateKey: 'bestiary_dragon', scale: 1.25, taxonomy: 'Dragon / Drake' },
        'D': { templateKey: 'bestiary_dragon', scale: 1.65, taxonomy: 'Great Dragon' },
        'e': { templateKey: 'bestiary_eye', scale: 0.92, isFloating: true, taxonomy: 'Eye' },
        'f': { templateKey: 'bestiary_lion', scale: 0.85, taxonomy: 'Cat / Feline' },
        'g': { templateKey: 'char_male_ranger', scale: 1.0, weaponKey: 'item_longsword', shieldKey: 'ph_shield', taxonomy: 'Easterling' },
        'G': { templateKey: 'bestiary_cyclops', scale: 1.48, weaponKey: 'item_greatclub', taxonomy: 'Giant' },
        'H': { templateKey: 'bestiary_wraith', scale: 1.22, isFloating: true, taxonomy: 'Lurking Horror' },
        'k': { templateKey: 'bestiary_kobold', scale: 0.95, weaponKey: 'ph_dagger', taxonomy: 'Kobold' },
        'm': { templateKey: 'obj_spider', scale: 0.92, taxonomy: 'Spider / Attercop' },
        'M': { templateKey: 'obj_spider', scale: 1.85, isBoss: true, taxonomy: 'Great Spider (Ungoliant)' },
        'N': { templateKey: 'bestiary_horror', scale: 1.45, taxonomy: 'Nameless Thing' },
        'o': { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' },
        'O': { templateKey: 'bestiary_ogre', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Ogre' },
        'p': { templateKey: 'char_male_peasant', scale: 0.95, taxonomy: 'Thrall' },
        'q': { templateKey: 'bestiary_bear', scale: 1.15, taxonomy: 'Quadruped / Beast' },
        'r': { templateKey: 'ph_street_rat', scale: 1.0, taxonomy: 'Rat / Rodent' },
        'R': { templateKey: 'bestiary_balrog', scale: 1.62, weaponKey: 'ph_sledgehammer', isBalrog: true, isBoss: true, taxonomy: 'Rauko / Balrog' },
        's': { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Serpent' },
        'S': { templateKey: 'obj_snake', scale: 1.25, taxonomy: 'Great Serpent' },
        't': { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' },
        'T': { templateKey: 'bestiary_troll', scale: 1.45, weaponKey: 'item_greatclub', taxonomy: 'Great Troll' },
        'u': { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_dark_elf', scale: 1.02, weaponKey: 'item_bow', taxonomy: 'Dark Elf / Glamhoth' },
        'v': { templateKey: 'char_male_priest', modelTemplateKey: 'bestiary_vampire', scale: 1.08, isFloating: true, taxonomy: 'Vampire' },
        'V': { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_morgoth', scale: 1.75, weaponKey: 'ph_sledgehammer', isMorgoth: true, isBoss: true, taxonomy: 'Valar / Morgoth' },
        'w': { templateKey: 'bestiary_wraith', scale: 1.08, isFloating: true, weaponKey: null, _seedWeapons: null, taxonomy: 'Shadow / Phantom' },
        'W': { templateKey: 'bestiary_wraith', scale: 1.15, isFloating: true, weaponKey: null, _seedWeapons: null, taxonomy: 'Wraith' },
        'y': { templateKey: 'bestiary_bird', scale: 0.92, isFloating: true, tintHex: '#18181b', isCorvid: true, taxonomy: 'Gorcrow / Crebain' },
        'z': { templateKey: 'bestiary_zombie', scale: 1.0, taxonomy: 'Mewlip (Undead)' },
        '&': { templateKey: 'env_tanglethorn', scale: 1.05, taxonomy: 'Thorn / Dead Bush' }
    };

    REALM_GLYPH_TABLES['nethack'] = {
        '@': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_wooden', taxonomy: 'Human / NPC' },
        'a': { templateKey: 'bestiary_ant', scale: 0.88, taxonomy: 'Ant / Insectoid' },
        'b': { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Acidic Blob / Cube' },
        'c': { templateKey: 'bestiary_cockatrice', scale: 0.92, tintHex: null, isCockatrice: true, taxonomy: 'Reptile / Petrifier' },
        'd': { templateKey: 'bestiary_husky', scale: 1.02, taxonomy: 'Canine / Pet' },
        'e': { templateKey: 'bestiary_eye', scale: 0.92, isFloating: true, taxonomy: 'Eye / Floating Sphere' },
        'f': { templateKey: 'bestiary_lion', scale: 0.85, taxonomy: 'Feline' },
        'g': { templateKey: 'bestiary_goblin', scale: 0.78, taxonomy: 'Gremlin / Gargoyle' },
        'h': { templateKey: 'bestiary_mind_flayer', scale: 1.04, weaponKey: 'item_staff', taxonomy: 'Humanoid / Mind Flayer' },
        'i': { templateKey: 'bestiary_imp', scale: 0.78, taxonomy: 'Imp / Minor Demon' },
        'j': { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Jelly / Ooze' },
        'k': { templateKey: 'obj_wasp', scale: 0.85, isFloating: true, taxonomy: 'Killer Bee / Insect' },
        'l': { templateKey: 'bestiary_goblin', scale: 0.74, taxonomy: 'Leprechaun' },
        'm': { templateKey: 'ph_chest', scale: 0.95, taxonomy: 'Mimic' },
        'n': { templateKey: 'char_female_peasant', scale: 0.95, taxonomy: 'Nymph' },
        'o': { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' },
        'p': { templateKey: 'ph_boulder', scaleY: 1.45, scaleXZ: 0.52, tintHex: '#78716c', taxonomy: 'Piercer' },
        'q': { templateKey: 'bestiary_bear', scale: 1.12, taxonomy: 'Quadruped / Leocrotta' },
        'r': { templateKey: 'ph_street_rat', scale: 1.0, taxonomy: 'Rodent' },
        's': { templateKey: 'obj_spider', scale: 0.92, taxonomy: 'Arachnid / Scorpion' },
        't': { templateKey: 'env_ooze_mound', scaleY: 0.18, scaleXZ: 1.38, tintHex: '#57534e', taxonomy: 'Trapper / Lurker' },
        'u': { templateKey: 'bestiary_horse', scale: 1.08, taxonomy: 'Unicorn / Equine' },
        'v': { templateKey: 'bestiary_vortex', scale: 0.95, isFloating: true, useAsciiTint: true, taxonomy: 'Vortex / Cloud' },
        'w': { templateKey: 'bestiary_worm_mass', scale: 1.0, useAsciiTint: true, taxonomy: 'Worm' },
        'x': { templateKey: 'bestiary_beetle', scale: 0.76, tintHex: '#9333ea', taxonomy: 'Grid Bug / Xan' },
        'y': { templateKey: 'bestiary_vortex', scale: 0.85, isFloating: true, useAsciiTint: true, emissiveHex: '#fde047', taxonomy: 'Floating Light' },
        'z': { templateKey: 'bestiary_golem', scale: 1.15, taxonomy: 'Zruty' },
        'A': { templateKey: 'char_valkyrie', modelTemplateKey: 'bestiary_archangel', scale: 1.18, isFloating: true, taxonomy: 'Angel / Archon' },
        'B': { templateKey: 'bestiary_bat', scale: 0.85, isFloating: true, taxonomy: 'Bat / Bird' },
        'C': { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Centaur' },
        'D': { templateKey: 'bestiary_dragon', scale: 1.55, useAsciiTint: true, taxonomy: 'Dragon' },
        'E': { templateKey: 'bestiary_vortex', scale: 1.15, isFloating: true, useAsciiTint: true, taxonomy: 'Elemental' },
        'F': { templateKey: 'env_fungi_cluster', scale: 0.92, useAsciiTint: true, taxonomy: 'Fungus / Mold' },
        'G': { templateKey: 'bestiary_goblin', scale: 0.82, weaponKey: 'item_pickaxe', taxonomy: 'Gnome (Humanoid)' },
        'H': { templateKey: 'bestiary_cyclops', scale: 1.35, weaponKey: 'ph_sledgehammer', taxonomy: 'Giant / Minotaur' },
        'J': { templateKey: 'bestiary_dragon', scale: 1.35, taxonomy: 'Jabberwock' },
        'K': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'ph_mace', taxonomy: 'Keystone Kop' },
        'L': { templateKey: 'bestiary_wraith', modelTemplateKey: 'bestiary_lich', scale: 1.10, isFloating: true, weaponKey: 'item_staff', taxonomy: 'Lich (Undead)' },
        'M': { templateKey: 'bestiary_zombie', modelTemplateKey: 'bestiary_mummy', scale: 1.05, taxonomy: 'Mummy (Undead)' },
        'N': { templateKey: 'bestiary_naga', scale: 1.08, taxonomy: 'Naga' },
        'O': { templateKey: 'bestiary_ogre', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Ogre' },
        'P': { templateKey: 'env_ooze_mound', scale: 1.05, useAsciiTint: true, taxonomy: 'Pudding / Ooze' },
        'Q': { templateKey: 'char_male_priest', scale: 0.95, taxonomy: 'Quantum Mechanic' },
        'R': { templateKey: 'bestiary_scorpion', scale: 0.95, taxonomy: 'Rust Monster / Disenchanter' },
        'S': { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake / Serpent' },
        'T': { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' },
        'U': { templateKey: 'bestiary_golem', scale: 1.18, taxonomy: 'Umber Hulk' },
        'V': { templateKey: 'char_male_ranger', modelTemplateKey: 'bestiary_vampire', scale: 1.08, weaponKey: 'item_rune_blade', taxonomy: 'Vampire (Undead)' },
        'W': { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, taxonomy: 'Wraith (Undead)' },
        'X': { templateKey: 'bestiary_golem', scale: 1.18, taxonomy: 'Xorn' },
        'Y': { templateKey: 'bestiary_bear', scale: 1.18, taxonomy: 'Owlbear / Ape' },
        'Z': { templateKey: 'bestiary_zombie', scale: 1.02, taxonomy: 'Zombie (Undead)' },
        '&': { templateKey: 'bestiary_balrog', scale: 1.55, weaponKey: 'ph_sledgehammer', isBoss: true, taxonomy: 'Major Demon' },
        ';': { templateKey: 'bestiary_aquatic', scale: 1.25, isFloating: true, taxonomy: 'Sea Monster' },
        ':': { templateKey: 'bestiary_lizard', scale: 0.95, taxonomy: 'Lizard / Reptile' },
        "'": { templateKey: 'bestiary_golem', scale: 1.15, taxonomy: 'Golem (Construct)' }
    };

    REALM_GLYPH_TABLES['dcss'] = {
        '@': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Adventurer / Hero' },
        'A': { templateKey: 'char_male_guard', modelTemplateKey: 'bestiary_archangel', _seedTemplates: ['char_male_guard', 'char_valkyrie'], scale: 1.22, isFloating: true, weaponKey: 'item_rune_blade', shieldKey: 'item_shield_raven', emissiveHex: '#fde047', taxonomy: 'Angel / Daeva' },
        'g': { templateKey: 'bestiary_goblin', scale: 0.85, weaponKey: 'ph_dagger', taxonomy: 'Goblin / Gnoll' },
        'h': { templateKey: 'bestiary_hobgoblin', scale: 0.98, weaponKey: 'item_greatclub', taxonomy: 'Hobgoblin' },
        'k': { templateKey: 'bestiary_kobold', scale: 0.88, weaponKey: 'ph_dagger', taxonomy: 'Kobold' },
        'o': { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' },
        'O': { templateKey: 'bestiary_ogre', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Ogre' },
        'T': { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' },
        'P': { templateKey: 'env_tanglethorn', scale: 0.95, taxonomy: 'Plant / Bush' },
        'f': { templateKey: 'env_fungi_cluster', scale: 0.92, useAsciiTint: true, taxonomy: 'Fungus' },
        'C': { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Centaur' },
        'd': { templateKey: 'bestiary_lizardfolk', scale: 1.12, weaponKey: 'item_spear', taxonomy: 'Draconian' },
        'D': { templateKey: 'bestiary_dragon', scale: 1.55, useAsciiTint: true, taxonomy: 'Dragon' },
        'E': { templateKey: 'bestiary_balrog', scale: 1.48, weaponKey: 'ph_sledgehammer', taxonomy: 'Executioner / Demon' },
        'e': { templateKey: 'bestiary_eye', scale: 1.05, isFloating: true, taxonomy: 'Eye / Elf' },
        'H': { templateKey: 'bestiary_hydra', scale: 1.32, taxonomy: 'Hydra' },
        'J': { templateKey: 'env_ooze_mound', scale: 1.0, useAsciiTint: true, taxonomy: 'Jelly / Slime' },
        's': { templateKey: 'obj_spider', scale: 0.95, taxonomy: 'Spider' },
        'S': { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake' },
        'w': { templateKey: 'bestiary_worm_mass', scale: 1.0, useAsciiTint: true, taxonomy: 'Worm' },
        'W': { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, taxonomy: 'Wraith' },
        'z': { templateKey: 'bestiary_zombie', scale: 1.0, taxonomy: 'Zombie' },
        'Z': { templateKey: 'bestiary_skeleton_warrior', scale: 1.0, weaponKey: 'item_goblin_sword', taxonomy: 'Skeleton' },
        'B': { templateKey: 'bestiary_beetle', scale: 1.05, taxonomy: 'Beetle' },
        'F': { templateKey: 'obj_frog', scale: 0.98, taxonomy: 'Frog' },
        'N': { templateKey: 'bestiary_naga', scale: 1.08, weaponKey: 'item_spear', taxonomy: 'Naga' },
        'M': { templateKey: 'bestiary_zombie', scale: 1.05, taxonomy: 'Mummy' },
        'V': { templateKey: 'char_male_ranger', scale: 1.08, weaponKey: 'item_rune_blade', taxonomy: 'Vampire' },
        'L': { templateKey: 'bestiary_wraith', scale: 1.12, isFloating: true, weaponKey: 'item_staff', taxonomy: 'Lich' },
        'K': { templateKey: 'bestiary_kobold', scale: 1.02, weaponKey: 'ph_saber', taxonomy: 'Kobold Demonologist' },
        '8': { templateKey: 'bestiary_golem', scale: 1.22, taxonomy: 'Golem / Statue' }
    };

    REALM_GLYPH_TABLES['brogue'] = {
        '@': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Adventurer / Hero' },
        'g': { templateKey: 'bestiary_goblin', scale: 0.85, weaponKey: 'item_spear', taxonomy: 'Goblin' },
        'k': { templateKey: 'bestiary_kobold', scale: 0.88, weaponKey: 'ph_dagger', taxonomy: 'Kobold' },
        'o': { templateKey: 'bestiary_ogre', scale: 1.25, weaponKey: 'item_greatclub', taxonomy: 'Ogre' },
        'd': { templateKey: 'char_male_ranger', scale: 1.0, weaponKey: 'ph_saber', taxonomy: 'Dar' },
        'C': { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Centaur' },
        'j': { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Pink Jelly' },
        'a': { templateKey: 'env_ooze_mound', scale: 0.90, useAsciiTint: true, taxonomy: 'Acid Mound' },
        'b': { templateKey: 'bestiary_quylthulg', scale: 0.96, isFloating: true, tintHex: '#84cc16', emissiveHex: '#a3e635', taxonomy: 'Bloat' },
        'e': { templateKey: 'bestiary_aquatic', scale: 1.22, isFloating: true, taxonomy: 'Eel' },
        'K': { templateKey: 'bestiary_kraken', scale: 1.35, isFloating: true, taxonomy: 'Kraken' },
        'p': { templateKey: 'char_female_peasant', scale: 0.65, isFloating: true, taxonomy: 'Pixie' },
        'm': { templateKey: 'bestiary_puglin', scale: 0.72, taxonomy: 'Monkey' },
        'w': { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, taxonomy: 'Wraith' },
        'W': { templateKey: 'bestiary_guardian', scale: 1.38, weaponKey: 'ph_axe', isBoss: true, taxonomy: 'Warden of Yendor' },
        'z': { templateKey: 'bestiary_zombie', scale: 1.0, taxonomy: 'Zombie' },
        'D': { templateKey: 'bestiary_dragon', scale: 1.55, taxonomy: 'Dragon' },
        'T': { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' },
        'H': { templateKey: 'bestiary_horror', modelTemplateKey: 'bestiary_tentacle_horror', scale: 1.32, taxonomy: 'Tentacle Horror' },
        'I': { templateKey: 'bestiary_vortex', scale: 1.15, isFloating: true, emissiveHex: '#ff4500', taxonomy: 'Elemental / Ifrit' },
        'G': { templateKey: 'bestiary_golem', scale: 1.22, taxonomy: 'Golem' }
    };

    REALM_GLYPH_TABLES['rogue'] = {
        '@': { templateKey: 'char_male_guard', scale: 1.02, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Adventurer / Hero' },
        'A': { templateKey: 'bestiary_aquatic', scale: 1.0, taxonomy: 'Aquatic / Aquator' },
        'B': { templateKey: 'bestiary_bat', scale: 0.82, isFloating: true, taxonomy: 'Bat' },
        'C': { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Hybrid / Centaur' },
        'D': { templateKey: 'bestiary_dragon', scale: 1.55, taxonomy: 'Dragon' },
        'E': { templateKey: 'bestiary_stork', scale: 1.05, taxonomy: 'Avian / Emu' },
        'F': { templateKey: 'env_tanglethorn', scale: 1.02, taxonomy: 'Flora / Venus Flytrap' },
        'G': { templateKey: 'bestiary_owl', scale: 1.25, isFloating: true, taxonomy: 'Hybrid / Griffin' },
        'H': { templateKey: 'bestiary_hobgoblin', scale: 0.98, weaponKey: 'item_greatclub', taxonomy: 'Hobgoblin' },
        'I': { templateKey: 'bestiary_frost_construct', scale: 1.12, emissiveHex: '#38bdf8', taxonomy: 'Construct / Ice Monster' },
        'J': { templateKey: 'bestiary_dragon', scale: 1.38, taxonomy: 'Dragon / Jabberwock' },
        'K': { templateKey: 'bestiary_bird', scale: 0.82, isFloating: true, tintHex: '#5c4636', isRaptor: true, taxonomy: 'Avian / Kestrel' },
        'L': { templateKey: 'bestiary_goblin', scale: 0.72, taxonomy: 'Fey / Leprechaun' },
        'M': { templateKey: 'bestiary_naga', scale: 1.18, weaponKey: 'item_bow', taxonomy: 'Monstrosity / Medusa' },
        'N': { templateKey: 'char_female_peasant', scale: 0.95, taxonomy: 'Fey / Nymph' },
        'O': { templateKey: 'bestiary_orc', scale: 1.0, weaponKey: 'item_goblin_sword', shieldKey: 'item_shield_wooden', taxonomy: 'Orc' },
        'P': { templateKey: 'bestiary_wraith', scale: 1.05, isFloating: true, taxonomy: 'Undead / Phantom' },
        'Q': { templateKey: 'bestiary_horse', scale: 1.02, taxonomy: 'Equine / Quagga' },
        'R': { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake / Rattlesnake' },
        'S': { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake' },
        'T': { templateKey: 'bestiary_troll', scale: 1.28, weaponKey: 'item_greatclub', taxonomy: 'Troll' },
        'U': { templateKey: 'bestiary_horse', scale: 1.08, taxonomy: 'Equine / Black Unicorn' },
        'V': { templateKey: 'char_male_ranger', scale: 1.08, weaponKey: 'item_longsword', taxonomy: 'Undead / Vampire' },
        'W': { templateKey: 'bestiary_wraith', scale: 1.10, isFloating: true, taxonomy: 'Undead / Wraith' },
        'X': { templateKey: 'ph_chest', scale: 0.95, taxonomy: 'Mimic / Xeroc' },
        'Y': { templateKey: 'bestiary_yeti', scale: 1.22, taxonomy: 'Beast / Yeti' },
        'Z': { templateKey: 'bestiary_zombie', scale: 1.0, taxonomy: 'Undead / Zombie' }
    };

    REALM_GLYPH_TABLES['frogcomposband'] = REALM_GLYPH_TABLES['angband'];
    REALM_GLYPH_TABLES['hengband'] = REALM_GLYPH_TABLES['angband'];
    REALM_GLYPH_TABLES['ryod'] = Object.assign({}, REALM_GLYPH_TABLES['angband'], {
        'X': { templateKey: 'bestiary_frost_construct', scale: 1.25, emissiveHex: '#c084fc', taxonomy: 'Construct / Guardian' }
    });

    // ---------------------------------------------------------------------------
    // 5. Tier 2 — Universal Morphological Species & Head-Noun Matcher
    // ---------------------------------------------------------------------------
    function matchUniversalSpecies(lower, normRealm, glyph = '') {
        const nonHumanoidGlyph = Boolean(glyph && 'DUWLPBCSZMEVJjmisrfdca'.includes(String(glyph).charAt(0)));
        // 1. Canines (Wolves, Dogs, Foxes, Hounds, Werewolves)
        if (/\b(wolf|wolves|warg|hound|jackal|coyote|fox|vixen|kitsune|dingo|canine|dog|puppy|shiba|terrier|husky|mastiff|pit bull|cerberus|fenrir|hellhound|hell hound|dhole|werewolf|wolfman|lycanthrope|fang|grip|carcharoth|draugluin|huan)\b/.test(lower)) {
            if (/\b(werewolf|wolfman|lycanthrope|draugluin)\b/.test(lower)) {
                const isDraug = /\bdraugluin\b/.test(lower);
                return { templateKey: 'bestiary_werewolf', scale: isDraug ? 1.44 : 1.12, weaponKey: (isDraug || normRealm === 'silq') ? null : 'ph_axe', isBoss: isDraug, taxonomy: 'Canine / Werewolf' };
            }
            if (/\b(carcharoth|huan|fenrir)\b/.test(lower)) {
                return { templateKey: 'bestiary_wolf', scale: 1.48, emissiveHex: /\bcarcharoth\b/.test(lower) ? '#ff4500' : null, isBoss: true, taxonomy: 'Great Wolf / Boss' };
            }
            if (/\b(hell hound|hellhound|cerberus|fire hound|plasma hound|lava hound)\b/.test(lower)) {
                return { templateKey: 'bestiary_hellhound', scale: 1.15, emissiveHex: '#ff4500', isBoss: /\bcerberus\b/i.test(lower), taxonomy: 'Canine / Hellhound' };
            }
            if (/\b(fox|vixen|kitsune|jackal|coyote|dingo)\b/.test(lower)) {
                return { templateKey: 'bestiary_fox', scale: 0.90, taxonomy: 'Canine / Wild' };
            }
            if (/\b(little dog|small dog|puppy|shiba|terrier)\b/.test(lower)) {
                return { templateKey: 'bestiary_shiba', scale: 0.80, taxonomy: 'Canine / Companion' };
            }
            const isElementalHound = /\b(hound|wolf)\b/.test(lower) && /\b(light|shadow|dark|air|water|earth|energy|ether|nexus|chaos|time|gravity|inertia|sound|shards|mana|multi-hued|aether|vibration|impact|acid|venom|cold|frost|ice|winter|nether|clear|tindalos|plasma|fire|force|disenchantment|kamikaze)\b/.test(lower);
            if (!isElementalHound && /\b(husky|large dog|dog|hound|bloodhound|war dog|mastiff|pit bull|blink dog)\b/.test(lower) && !/\b(wild dog|fang|grip|frost hound|cold hound|ice hound|winter hound|winter wolf)\b/.test(lower)) {
                return { templateKey: 'bestiary_husky', scale: 1.02, taxonomy: 'Canine / Hound' };
            }
            return { templateKey: 'bestiary_wolf', scale: 1.0, useAsciiTint: isElementalHound, taxonomy: 'Canine / Wolf' };
        }

        // 2. Felines (Cats, Panthers, Tigers, Lions, Sabre-tooths)
        if (/\b(cat|kitten|housecat|panther|tiger|lion|leopard|cougar|cheetah|lynx|jaguar|puma|smilodon|sabre-tooth|feline|manticore)\b/.test(lower)) {
            const isKitten = /\bkitten\b/.test(lower);
            const isSmall = isKitten || /\b(housecat|wild cat|scrawny cat)\b/.test(lower);
            const isAlleyCat = /\b(cat|kitten|housecat|scrawny cat|wild cat|alley cat)\b/.test(lower) && !/\b(large cat|sabre-tooth|smilodon|tiger|lion|panther|leopard|cougar|cheetah|lynx|jaguar|puma|manticore)\b/.test(lower);
            const isLarge = /\b(sabre-tooth|smilodon|tiger|lion|manticore)\b/.test(lower);
            const catTint = /\b(black|panther)\b/.test(lower) ? '#1f2937' : (/\bwhite\b/.test(lower) ? '#f1f5f9' : (/\btiger\b/.test(lower) ? '#ea580c' : null));
            return {
                templateKey: 'bestiary_lion',
                modelTemplateKey: isAlleyCat ? 'bestiary_town_cat' : undefined,
                scale: isKitten ? 0.34 : (isSmall ? 0.44 : (isLarge ? 1.18 : 0.95)),
                tintHex: catTint,
                useAsciiTint: false,
                taxonomy: 'Feline'
            };
        }

        // 3. Bears & Heavy Quadrupeds
        if (/\b(mammoth|mastodon|elephant|mumak|oliphant|baluchitherium|titanother)\b/.test(lower)) {
            return { templateKey: 'bestiary_mumak', scale: 1.55, taxonomy: 'Beast / Mumak' };
        }
        if (/\b(bear|grizzly|polar bear|werebear|beorn|owlbear|badger|wolverine|boar|pig|swine|warthog|rhino|hippo|hippopotamus|bison|buffalo|ox|bull|aurochs|catoblepas|leocrotta)\b/.test(lower)) {
            const isArmored = /\b(armored|armoured|war|battle|iron|siege|werebear|beorn)\b/.test(lower);
            const isCatoblepas = /\bcatoblepas\b/.test(lower);
            return { templateKey: isArmored ? 'bestiary_bear_armored' : 'bestiary_bear', scale: isCatoblepas ? 1.30 : 1.15, tintHex: isCatoblepas ? '#3f3f46' : null, taxonomy: isCatoblepas ? 'Monstrosity / Catoblepas' : 'Beast / Quadruped' };
        }

        // 4. Equines & Hybrids (Horses, Unicorns, Centaurs)
        if (/\b(horse|pony|steed|stallion|mare|unicorn|pegasus|donkey|mule|zebra|centaur|yaktaur|quagga|hippogriff)\b/.test(lower)) {
            if (/\b(centaur|yaktaur)\b/.test(lower)) {
                return { templateKey: 'bestiary_centaur', scale: 1.22, weaponKey: 'item_bow', taxonomy: 'Hybrid / Centaur' };
            }
            return { templateKey: 'bestiary_horse', scale: 1.05, taxonomy: 'Equine' };
        }

        // 5. Rodents & Wererats
        if (/\b(wererat|skaven|ratman)\b/.test(lower)) {
            return { templateKey: 'ph_street_rat', scale: 1.38, tintHex: '#57534e', taxonomy: 'Lycanthrope / Wererat' };
        }
        if (/\b(rat|mouse|mice|rodent|vole|mole|shrew|beaver|muskrat|ferret|weasel|stoat|rabid|vermin)\b/.test(lower)) {
            return { templateKey: 'ph_street_rat', scale: 1.0, taxonomy: 'Rodent' };
        }

        // 6. Bats
        if (/\b(bat|vampire bat|megabat|fruit bat|doombat|stirge)\b/.test(lower)) {
            return { templateKey: 'bestiary_bat', scale: 0.85, isFloating: true, taxonomy: 'Bat' };
        }

        // 7. Birds / Avian
        if (/\b(bird|crow|raven|crebain|gorcrow|craban|eagle|falcon|hawk|grimhawk|kestrel|owl|vulture|buzzard|condor|harpy|roc|seagull|crane|heron|swan|flamingo|stork|emu|ostrich|phoenix|cockatrice|chickatrice|pyrolisk|tengu|griffin|griffon)\b/.test(lower)) {
            if (/\b(clockwork|mechanical|brass|bronze|iron)\b.*\b(owl|bird|automaton|construct|sentinel|guardian)\b|\bclockwork\b(?!.*\bbee\b)/.test(lower)) return { templateKey: 'bestiary_clockwork', scale: 1.05, isFloating: true, taxonomy: 'Construct / Clockwork' };
            if (/\b(owl|tengu|griffin|griffon|harpy)\b/.test(lower)) return { templateKey: 'bestiary_owl', scale: 1.05, isFloating: true, taxonomy: 'Avian / Owl' };
            if (/\bpyrolisk\b/.test(lower)) return { templateKey: 'bestiary_cockatrice', scale: 0.94, emissiveHex: '#ea580c', isCockatrice: true, taxonomy: 'Reptile / Pyrolisk' };
            if (/\b(cockatrice|chickatrice)\b/.test(lower)) return { templateKey: 'bestiary_cockatrice', scale: 0.92, tintHex: null, isCockatrice: true, taxonomy: 'Reptile / Petrifier' };
            if (/\bflamingo\b/.test(lower)) return { templateKey: 'bestiary_stork', scale: 1.02, taxonomy: 'Avian / Stork' };
            if (/\b(stork|crane|heron|swan|emu|ostrich)\b/.test(lower)) return { templateKey: 'bestiary_stork', scale: 1.05, taxonomy: 'Avian / Stork' };
            if (/\b(crow|raven|crebain|gorcrow|craban)\b/.test(lower)) return { templateKey: 'bestiary_bird', scale: 0.92, isFloating: true, tintHex: '#18181b', isCorvid: true, taxonomy: 'Avian / Corvid' };
            if (/\bphoenix\b/.test(lower)) return { templateKey: 'bestiary_bird', scale: 1.32, isFloating: true, tintHex: '#dc2626', emissiveHex: '#f97316', isRaptor: true, taxonomy: 'Avian / Phoenix' };
            if (/\b(eagle|hawk|grimhawk|falcon|kestrel|condor|vulture|buzzard|roc)\b/.test(lower)) return { templateKey: 'bestiary_bird', scale: 1.18, isFloating: true, tintHex: '#5c4636', isRaptor: true, taxonomy: 'Avian / Raptor' };
            return { templateKey: 'bestiary_bird', scale: 0.92, isFloating: true, tintHex: '#5c4636', taxonomy: 'Avian / Bird' };
        }

        // 8. Spiders & Arachnids
        if (/\b(spider|tarantula|attercop|arachnid|shelob|ungoliant|drider|black widow|recluse|weaver|spinner)\b/.test(lower)) {
            return { templateKey: 'obj_spider', scale: 0.95, taxonomy: 'Spider / Arachnid' };
        }

        // 9. Scorpions & Rust Beasts
        if (/\b(scorpion|pedipalp|rust monster|disenchanter)\b/.test(lower)) {
            return { templateKey: 'bestiary_scorpion', scale: 0.95, taxonomy: 'Arachnid / Scorpion' };
        }

        // 10. Beetles, Ants, Centipedes, Wasps/Insects
        if (/\b(beetle|scarab|stag|weevil|cockroach|roach|radroach|bug|grid bug|xan|tick|flea|louse|lice|mite)\b/.test(lower)) {
            const bugTint = /\bgrid bug\b/.test(lower) ? '#9333ea' : (/\bxan\b/.test(lower) ? '#ec4899' : null);
            return { templateKey: 'bestiary_beetle', scale: 0.92, tintHex: bugTint, useAsciiTint: !bugTint, taxonomy: 'Insect / Beetle' };
        }
        if (/\b(ant|formic|termite|myrmex)\b/.test(lower)) {
            return { templateKey: 'bestiary_ant', scale: 0.88, useAsciiTint: true, taxonomy: 'Insect / Ant' };
        }
        if (/\b(centipede|stegocentipede|millipede|earwig|crawler)\b/.test(lower)) {
            return { templateKey: 'bestiary_centipede', scale: 0.92, useAsciiTint: true, taxonomy: 'Insect / Centipede' };
        }
        if (/\b(wasp|bee|hornet|bumblebee|yellowjacket|fly|dragonfly|firefly|hummerhorn|moth|butterfly|mosquito|gnat|locust|mantis)\b/.test(lower)) {
            return { templateKey: 'obj_wasp', scale: 0.85, isFloating: true, taxonomy: 'Insect / Flyer' };
        }

        // 11. Snakes & Serpents
        if (/\b(snake|serpent|viper|cobra|asp|python|boa|mamba|adder|rattlesnake|sidewinder|constrictor|anaconda|copperhead|krait|moccasin|couatl)\b/.test(lower)) {
            return { templateKey: 'obj_snake', scale: 0.95, taxonomy: 'Snake / Serpent' };
        }

        // 12. Nagas, Medusas & Merfolk
        if (/\b(naga|medusa|gorgon|siren|merfolk|mermaid|triton|lamia)\b/.test(lower)) {
            return { templateKey: 'bestiary_naga', scale: 1.08, weaponKey: /archer|medusa|bow/i.test(lower) ? 'item_bow' : 'ph_saber', taxonomy: 'Naga / Merfolk' };
        }

        // 13. Hydras
        if (/\b(hydra|lernaean|orochi)\b/.test(lower)) {
            return { templateKey: 'bestiary_hydra', scale: 1.32, useAsciiTint: true, taxonomy: 'Multi-Headed Hydra' };
        }

        // 14. Dragons, Drakes & Wyrms
        if (/\b(dragon|drake|wyrm|wyvern|dragonet|fyrdrake|lindworm|amphiptere|jabberwock)\b/.test(lower)) {
            const isAncient = /\b(ancient|great|elder|lord|king|emperor|arch|sky|ethereal)\b/.test(lower);
            return { templateKey: 'bestiary_dragon', scale: isAncient ? 1.55 : 1.22, useAsciiTint: true, taxonomy: 'Dragon' };
        }

        // 15. Frogs & Toads
        if (/\b(frog|toad|bullfrog|cane toad|treefrog|tadpole|kappa)\b/.test(lower)) {
            return { templateKey: 'obj_frog', scale: 0.95, taxonomy: 'Amphibian / Frog' };
        }

        // 16. Lizards, Newts, Reptiles & Dinosaurs
        if (/\b(lizard|newt|axolotl|gecko|iguana|chameleon|basilisk|komodo|gila|crocodile|alligator|caiman|salamander|tuatara|skink|monitor|raptor|velociraptor|tyrannosaur|triceratops|stegosaur|ankylosaur|dinosaur|turtle|tortoise|snapping)\b/.test(lower)) {
            return { templateKey: 'bestiary_lizard', scale: 0.95, taxonomy: 'Reptile / Lizard' };
        }

        // 17. Aquatic & Cephalopods
        if (/\b(kraken|octopus|squid|octopode|cuttlefish|leviathan|mindwitness|watcher in the water)\b/.test(lower)) {
            return { templateKey: 'bestiary_kraken', scale: 1.35, isFloating: true, taxonomy: 'Aquatic / Cephalopod' };
        }
        if (/\b(fish|eel|shark|piranha|barracuda|pike|carp|trout|salmon|catfish|angler|crab|lobster|crayfish|jellyfish|seahorse|manta|ray|aquator)\b/.test(lower)) {
            return { templateKey: 'bestiary_aquatic', scale: 0.98, isFloating: true, taxonomy: 'Aquatic Creature' };
        }

        // 18. Eyes, Beholders & Spheres
        if (/\b(eye|eyeball|beholder|gazer|spectator|death Tyrant|director|observer|sphere|lens|orb of eyes)\b/.test(lower)) {
            return { templateKey: 'bestiary_eye', scale: 0.95, isFloating: true, floatHeight: 0.40, taxonomy: 'Floating Eye' };
        }

        // 19. Vortices & Elementals
        if (/\b(vortex|elemental|ifrit|efreet|efreeti|djinn|djinni|genie|whirlwind|tornado|cyclone|maelstrom|tempest|dust devil|wisp|will-o-the-wisp|will o' the wisp|ball lightning|nexus|plasma|mana storm|spark|orb of|yellow light|floating orb|blinking light|weird fume|noxious fume|colour out of space|shardstorm|living fire)\b/.test(lower)) {
            return { templateKey: 'bestiary_vortex', scale: 0.95, isFloating: true, floatHeight: 0.25, useAsciiTint: true, taxonomy: 'Elemental / Vortex' };
        }

        // 20. Jellies, Oozes, Slimes, Gelatinous Cubes & Ambush Sheets
        if (/\bgelatinous cube\b/.test(lower)) {
            return { templateKey: 'env_gelatinous_cube', scale: 1.0, taxonomy: 'Ooze / Gelatinous Cube' };
        }
        if (/\b(trapper|lurker above)\b/.test(lower)) {
            return { templateKey: 'env_ooze_mound', scaleY: 0.18, scaleXZ: 1.38, tintHex: '#57534e', taxonomy: 'Monstrosity / Lurker' };
        }
        if (/\b(jelly|ooze|slime|blob|pudding|cube|gelatinous|amoeba|protoplasm|mucus|goop|ichor|shoggoth|icky thing)\b/.test(lower)) {
            return { templateKey: 'env_ooze_mound', scale: 0.95, useAsciiTint: true, taxonomy: 'Ooze / Slime' };
        }

        // 21. Mushrooms, Molds & Fungi
        if (/\b(mushroom|fungus|fungi|mold|mould|shrieker|spore|myconid|puffball|toadstool|lichen)\b/.test(lower)) {
            return { templateKey: 'env_fungi_cluster', scale: 0.92, useAsciiTint: true, taxonomy: 'Fungi / Mushroom' };
        }

        // 22. Trees, Bushes, Thorns & Flora
        if (/\b(huorn|old man willow|willow|treant|ent|treeman|shambling mangrove|whipping willow)\b/.test(lower)) {
            const isHuorn = /\bhuorn\b/.test(lower);
            const isWillow = /\bold man willow\b/.test(lower);
            return { templateKey: 'bestiary_treeman', scale: isWillow ? 1.45 : (isHuorn ? 1.25 : 1.32), isBoss: isWillow, taxonomy: isHuorn ? 'Flora / Huorn' : 'Flora / Treant' };
        }
        if (/\b(plant|bush|tree|tanglethorn|thorn|briar|vine|creeper|strangler|triffid|mandrake|shambling mound|kelp|flytrap|weed)\b/.test(lower)) {
            return { templateKey: 'env_tanglethorn', scale: 1.0, taxonomy: 'Flora / Plant' };
        }

        // 23. Worms, Maggots & Crawlers
        if (/\b(worm|maggot|grub|larva|leech|slug|snail|nematode|tapeworm|hookworm|rotifer|caterpillar)\b/.test(lower)) {
            const wormTint = /\bgreen\b/.test(lower) ? '#22c55e'
                : (/\bwhite|maggot|grub|larva\b/.test(lower) ? '#e2e8f0'
                : (/\bred\b/.test(lower) ? '#dc2626'
                : (/\byellow|ochre\b/.test(lower) ? '#ca8a04'
                : (/\bpurple|violet\b/.test(lower) ? '#9333ea'
                : (/\bnether|black\b/.test(lower) ? '#312e81'
                : (/\bclear\b/.test(lower) ? '#bae6fd' : null))))));
            return { templateKey: 'bestiary_worm_mass', scale: 1.0, tintHex: wormTint, useAsciiTint: !wormTint, roughness: 0.26, metalness: 0.06, tintStrength: 0.85, taxonomy: 'Worm / Crawler' };
        }

        // 24. Quylthulgs & Gas Bloats
        if (/\bquylthulg\b/.test(lower)) {
            return { templateKey: 'bestiary_quylthulg', scale: 0.95, useAsciiTint: true, taxonomy: 'Quylthulg' };
        }
        if (/\b(pit bloat|bloat|bloated|gas spore)\b/.test(lower) && !/\b(zombie|ghoul|corpse|mummy)\b/.test(lower)) {
            return { templateKey: 'bestiary_quylthulg', scale: 0.96, isFloating: true, tintHex: '#84cc16', emissiveHex: '#a3e635', taxonomy: 'Aberration / Bloat' };
        }

        // 25. Mimics, Creeping Coins & Animated Weapons
        if (/\bcreeping.*coins\b/.test(lower)) {
            return { templateKey: 'item_gold', scale: 1.0, taxonomy: 'Creeping Coins' };
        }
        if (/\b(mimic|xeroc)\b/.test(lower)) {
            if (/potion/.test(lower)) return { templateKey: 'ph_potion_flask', scale: 1.0, taxonomy: 'Potion Mimic' };
            if (/scroll/.test(lower)) return { templateKey: 'item_scroll', scale: 1.0, taxonomy: 'Scroll Mimic' };
            if (/book/.test(lower)) return { templateKey: 'ph_book', scale: 1.0, taxonomy: 'Book Mimic' };
            if (/ring/.test(lower)) return { templateKey: 'item_ring', scale: 0.95, taxonomy: 'Ring Mimic' };
            if (/crystal|orb/.test(lower)) return { templateKey: 'ph_crystal', scale: 0.85, taxonomy: 'Relic Mimic' };
            return { templateKey: 'ph_chest', modelTemplateKey: 'bestiary_mimic', scale: 0.95, taxonomy: 'Chest Mimic / Coins' };
        }
        if (/animated.*(?:axe|pike|staff|blade|sword)|death scythe|death sword|spectral blade|dancing sword/.test(lower)) {
            return { templateKey: 'item_greatsword', scale: 1.15, isFloating: true, floatHeight: 0.35, taxonomy: 'Animated Weapon' };
        }

        // 26. Skeletons & Undead Skulls
        if (/\b(cacodemon|flaming skull|burning skull|demon skull|hell skull|horned skull)\b/.test(lower)) {
            return { templateKey: 'bestiary_demon_skull', scale: 1.08, isFloating: true, taxonomy: 'Demon / Skull' };
        }
        if (/\b(skull druj|floating skull|demilich)\b/.test(lower)) {
            return { templateKey: 'bestiary_skull', scale: 1.05, isFloating: true, taxonomy: 'Undead / Skull' };
        }
        if (/\b(skeleton|skeletal|druj|bone|osteon)\b/.test(lower)) {
            const isKnight = /\b(armored|armoured|knight|warrior|lord|champion|king|guard|paladin|general|captain|druj|hero|halberdier|pikeman)\b/.test(lower);
            const explicitWeapon = /\bhalberdier\b/.test(lower)
                ? 'item_halberd'
                : (/\b(pikeman|lancer|spearman)\b/.test(lower)
                    ? 'item_spear'
                    : (/\b(archer|bowman|marksman)\b/.test(lower) ? 'item_bow' : null));
            return {
                templateKey: isKnight ? 'bestiary_skeleton_knight' : 'bestiary_skeleton_warrior',
                scale: 1.0,
                weaponKey: explicitWeapon,
                _seedWeapons: explicitWeapon ? null : (isKnight
                    ? ['item_longsword', 'ph_axe', 'ph_mace', 'ph_hammer', 'item_spear', 'item_greatsword']
                    : ['item_goblin_sword', 'ph_hatchet', 'ph_dagger', 'item_spear', 'ph_saber', 'ph_mace']),
                _seedShields: isKnight
                    ? ['item_shield_raven', 'item_shield_metal', 'ph_shield', null]
                    : ['item_shield_wooden', 'item_shield_wicker', null, null],
                taxonomy: 'Skeleton (Undead)'
            };
        }

        // 27. Zombies, Mummies & Ghouls
        if (/\b(zombie|zombified|ghoul|ghast|wight|barrow-wight|mummy|mummified|revenant|draugr|cadaver|corpse|rotter|shambler|walker|undead|mewlip)\b/.test(lower)) {
            const isMummy = /\b(mummy|mummified)\b/.test(lower);
            return {
                templateKey: 'bestiary_zombie',
                modelTemplateKey: isMummy ? 'bestiary_mummy' : undefined,
                scale: 1.02,
                _seedWeapons: /wight|draugr|revenant/i.test(lower) ? ['item_longsword', 'ph_axe', 'ph_mace'] : null,
                taxonomy: isMummy ? 'Mummy (Undead)' : 'Zombie / Mummy (Undead)'
            };
        }

        // 28. Wraiths, Spectres, Ghosts, Liches, Nazgul & Vampires
        if (/\b(vampire|nosferatu|vampiric)\b/.test(lower)) {
            return {
                templateKey: 'char_male_ranger',
                modelTemplateKey: 'bestiary_vampire',
                scale: 1.08,
                weaponKey: 'item_rune_blade',
                tintHex: '#1f1626',
                emissiveHex: '#991b1b',
                isVampire: true,
                taxonomy: 'Vampire (Undead)'
            };
        }
        if (/\b(wraith|ghost|spectre|specter|shade|shadow|phantom|phantasm|apparition|poltergeist|banshee|eidolon|spirit|haunt|nightmare|dread|lich|archlich|nazgul|ringwraith)\b/.test(lower)) {
            const isLich = /\b(lich|archlich)\b/.test(lower);
            const isBanshee = !isLich && /\b(banshee|poltergeist|apparition)\b/.test(lower);
            const isArmedWraith = /\b(wraith|nazgul|ringwraith)\b/.test(lower) && normRealm !== 'silq';
            return {
                templateKey: 'bestiary_wraith',
                modelTemplateKey: isLich ? 'bestiary_lich' : (isBanshee ? 'bestiary_banshee' : undefined),
                scale: isLich ? 1.10 : 1.05,
                isFloating: true,
                _seedWeapons: isLich ? null : (isArmedWraith ? ['item_rune_blade', 'item_greatsword', 'ph_estoc'] : null),
                taxonomy: isLich ? 'Lich (Undead)' : (isBanshee ? 'Banshee / Wraith (Undead)' : 'Wraith / Ghost (Undead)')
            };
        }

        // 29. Frost Constructs, Golems, Statues, Gargoyles, Piercers & Constructs
        if (/\b(ice monster|frost construct|ice construct|glacial construct|ice horror|frost horror|ice-horror|frost-wraith|frost wraith|rime construct)\b/.test(lower)) {
            return { templateKey: 'bestiary_frost_construct', scale: 1.12, emissiveHex: '#38bdf8', taxonomy: 'Construct / Ice Monster' };
        }
        if (/\bpiercer\b/.test(lower)) {
            return { templateKey: 'ph_boulder', scaleY: 1.45, scaleXZ: 0.52, tintHex: '#78716c', taxonomy: 'Monstrosity / Piercer' };
        }
        if (/\b(golem|gargoyle|statue|idol|automaton|construct|colossus|caryatid|sentinel|totem|turret|xorn|xaren|roper|colbran|pukelman|drolem|silent watcher|monolith|obelisk|umber hulk|zruty)\b/.test(lower)) {
            const isStatue = /\b(statue|idol|gargoyle|caryatid|totem|turret|sentinel|silent watcher|pukelman)\b/.test(lower) && !/\bgolem\b/.test(lower);
            const isGargoyle = /\bgargoyle\b/.test(lower);
            return {
                templateKey: isStatue ? 'bestiary_statue' : 'bestiary_golem',
                modelTemplateKey: isGargoyle ? 'bestiary_gargoyle' : undefined,
                scale: 1.18,
                taxonomy: isGargoyle ? 'Gargoyle / Construct' : (isStatue ? 'Statue / Construct' : 'Golem (Construct)')
            };
        }

        // 30. Demons, Imps, Balrogs, Cthulhu & Illithids
        if (/\b(mind flayer|illithid|ulitharid|alhoon)\b/.test(lower)) {
            return { templateKey: 'bestiary_mind_flayer', scale: 1.06, isFloating: true, weaponKey: 'item_staff', isMindFlayer: true, tintHex: '#581c87', taxonomy: 'Illithid / Mind Flayer' };
        }
        if (/\b(demon|imp|quasit|homunculus|devil|fiend|balrog|rauko|succubus|incubus|erinyes|marilith|vrock|hezrou|glabrezu|nalfeshnee|balor|pit fiend|lemure|maneh|dretch|hellion|tormentor|cacodemon|executioner|cthulhu|barlgura)\b/.test(lower)) {
            const isMajor = /\b(balrog|rauko|balor|arch-demon|demon lord|greater|executioner|cthulhu|cyberdemon)\b/.test(lower);
            const isLesserFiend = !isMajor && /\b(pit fiend|marilith|vrock|hezrou|glabrezu|nalfeshnee|barlgura|shadow demon)\b/.test(lower);
            return {
                templateKey: isMajor ? 'bestiary_balrog' : (isLesserFiend ? 'bestiary_demon_lesser' : 'bestiary_imp'),
                scale: isMajor ? 1.48 : (isLesserFiend ? 1.24 : 0.88),
                weaponKey: isMajor ? 'ph_sledgehammer' : (isLesserFiend ? 'ph_axe' : null),
                isBalrog: /\b(balrog|rauko)\b/.test(lower),
                taxonomy: isMajor ? 'Major Demon' : (isLesserFiend ? 'Lesser Demon' : 'Minor Demon')
            };
        }

        // 31. Angels, Archons, Ainur & Valkyries
        if (/\b(angel|archangel|archon|seraph|cherub|deva|planetar|solar|valkyrie|einherjar|ainu|ainur|maia|maiar|ki-rin)\b/.test(lower)) {
            const isFemaleCelestial = /\b(valkyrie|varda|yavanna|nessa|este|vaire|vana|melian|maiden)\b/.test(lower);
            const isArchangel = /\b(angel|archangel|archon|seraph|planetar|solar|deva)\b/.test(lower);
            return {
                templateKey: isFemaleCelestial ? 'char_valkyrie' : 'char_male_guard',
                modelTemplateKey: (!isFemaleCelestial && isArchangel) ? 'bestiary_archangel' : undefined,
                _seedTemplates: (isFemaleCelestial || isArchangel) ? null : ['char_male_guard', 'char_valkyrie'],
                scale: 1.20,
                isFloating: true,
                weaponKey: 'item_rune_blade',
                shieldKey: 'item_shield_raven',
                emissiveHex: '#fde047',
                taxonomy: 'Celestial / Ainu'
            };
        }

        // 32. Kobolds
        if (/\bkobold\b/.test(lower)) {
            return {
                templateKey: 'bestiary_kobold',
                scale: 0.95,
                _seedWeapons: ['ph_dagger', 'item_spear', 'ph_hatchet', 'item_goblin_sword', 'item_bow'],
                _seedShields: ['item_shield_wicker', 'item_shield_wooden', null],
                taxonomy: 'Kobold'
            };
        }

        // 33. Yeeks vs Monkeys
        if (/\byeek\b/.test(lower)) {
            return { templateKey: 'bestiary_goblin', scale: 0.76, weaponKey: 'ph_dagger', taxonomy: 'Yeek' };
        }
        if (/\b(gremlin|grue|boggart|brownie|pixie|sprite|quickling|monkey|ape)\b/.test(lower)) {
            return { templateKey: 'bestiary_puglin', scale: 0.72, taxonomy: 'Beast / Creature' };
        }

        // 34. Hobgoblins, Orcs, Uruks & Goblins
        if (/\b(hobgoblin|bugbear|uruk)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_hobgoblin',
                scale: 1.05,
                _seedWeapons: ['item_greatclub', 'ph_mace', 'ph_axe', 'item_morningstar', 'item_spear', 'item_longsword'],
                _seedShields: ['item_shield_wooden', 'item_shield_leather', 'item_shield_metal', null],
                taxonomy: 'Hobgoblin / Uruk'
            };
        }
        if (/\b(orc|snaga)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_orc',
                _seedTemplates: ['bestiary_orc', 'bestiary_orc', 'bestiary_orc_female'],
                scale: 1.0,
                _seedWeapons: ['item_goblin_sword', 'ph_saber', 'ph_axe', 'item_spear', 'item_morningstar', 'ph_mace'],
                _seedShields: ['item_shield_wooden', 'item_shield_leather', 'item_shield_metal', null],
                taxonomy: 'Orc'
            };
        }
        if (/\b(goblin|nibelung|gnome|leprechaun|spriggan)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_goblin',
                scale: 0.85,
                _seedWeapons: /gnome/i.test(lower) ? ['item_pickaxe', 'ph_hammer', 'ph_dagger'] : ['ph_dagger', 'ph_hatchet', 'item_goblin_sword', 'item_spear'],
                _seedShields: ['item_shield_wicker', null],
                taxonomy: /gnome/i.test(lower) ? 'Gnome' : 'Goblin'
            };
        }

        // 35. Gnolls
        if (/\b(gnoll|flind)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_gnoll',
                scale: 1.02,
                _seedWeapons: ['ph_axe', 'item_morningstar', 'item_spear', 'item_greatclub'],
                _seedShields: ['item_shield_leather', 'item_shield_wooden', null],
                taxonomy: 'Gnoll'
            };
        }

        // 36. Lizardfolk & Draconians
        if (/\b(lizardfolk|lizardman|saurian|draconian|troglodyte|skink)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_lizardfolk',
                scale: 1.05,
                _seedWeapons: ['item_spear', 'ph_hatchet', 'item_greatclub', 'ph_saber'],
                _seedShields: ['item_shield_wicker', 'item_shield_wooden', null],
                taxonomy: 'Lizardfolk / Draconian'
            };
        }

        // 37. Trolls, Ogres, Yetis, Giants, Cyclopes & Minotaurs
        if (/\b(yeti|sasquatch|abominable|wendigo|snow beast)\b/.test(lower)) {
            return { templateKey: 'bestiary_yeti', scale: 1.22, taxonomy: 'Yeti / Beast' };
        }
        if (/\b(cyclops|giant|titan|ettin|jotun|goliath|colossus)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_cyclops',
                scale: 1.38,
                _seedWeapons: ['ph_sledgehammer', 'item_greatclub', 'ph_axe', 'item_greatsword'],
                taxonomy: 'Giant / Cyclops'
            };
        }
        if (/\b(ogre|oni)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_ogre',
                scale: 1.25,
                _seedWeapons: ['item_greatclub', 'item_morningstar', 'ph_sledgehammer', 'ph_axe'],
                taxonomy: 'Ogre'
            };
        }
        if (/\b(troll|olog|half-troll)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_troll',
                scale: 1.28,
                _seedWeapons: ['item_greatclub', 'ph_sledgehammer', 'ph_axe', 'item_morningstar'],
                taxonomy: 'Troll'
            };
        }
        if (/\b(minotaur warrior|bull-headed)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_minotaur_classic',
                scale: 1.32,
                weaponKey: 'ph_axe',
                taxonomy: 'Monstrosity / Minotaur'
            };
        }
        if (/\bminotaur\b/.test(lower)) {
            return {
                templateKey: 'bestiary_minotaur',
                scale: 1.32,
                weaponKey: 'ph_axe',
                taxonomy: 'Monstrosity / Minotaur'
            };
        }
        if (/\b(chimera|manticore|gorgon|guardian)\b/.test(lower)) {
            return {
                templateKey: 'bestiary_guardian',
                scale: 1.26,
                weaponKey: 'ph_axe',
                taxonomy: 'Hybrid / Guardian'
            };
        }

        // 38. Dwarves, Elves, Halflings & Humanoid Classes/Townsfolk
        if (/\bsigmund\b/.test(lower)) {
            return { templateKey: 'char_male_priest', scale: 1.05, weaponKey: 'item_spear', tintHex: '#312e81', isBoss: true, taxonomy: 'Human / Reaper Mage' };
        }
        if (/\bbeleg\b/.test(lower)) {
            return { templateKey: 'char_male_ranger', scale: 1.06, weaponKey: 'item_bow', isBoss: true, taxonomy: 'Elf / Hero (Beleg)' };
        }
        if (/\bmablung\b/.test(lower)) {
            return { templateKey: 'char_male_guard', scale: 1.06, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', isBoss: true, taxonomy: 'Elf / Captain (Mablung)' };
        }
        if (/\b(adventurer|hero|wanderer|delver|avatar|player|scion|dunedain|edain|noldo|noldor|sindar)\b/.test(lower)) {
            return { templateKey: 'char_male_guard', scale: 1.04, weaponKey: 'item_longsword', shieldKey: 'item_shield_raven', taxonomy: 'Hero / Armored Warrior' };
        }
        if (/\b(dwarf|dwarven|dwarvish|duergar|naugrim)\b/.test(lower)) {
            return {
                templateKey: 'char_male_ranger',
                modelTemplateKey: 'bestiary_dwarf',
                scale: 1.0,
                _seedWeapons: ['ph_axe', 'ph_hammer', 'ph_sledgehammer', 'item_pickaxe'],
                _seedShields: ['ph_shield', 'item_shield_metal', 'item_shield_wooden'],
                taxonomy: 'Humanoid / Dwarf'
            };
        }
        if (/\b(elf|elven|elvish|drow|dark elf|deep elf|wood elf|high elf|glamhoth|nandor|sindar|noldor)\b/.test(lower)) {
            const isDarkElf = /\b(drow|dark elf|deep elf)\b/.test(lower);
            return {
                templateKey: 'char_male_ranger',
                modelTemplateKey: isDarkElf ? 'bestiary_dark_elf' : undefined,
                scaleY: 1.06,
                scaleXZ: 0.92,
                _seedWeapons: ['item_bow', 'ph_saber', 'item_longsword', 'item_spear'],
                taxonomy: isDarkElf ? 'Humanoid / Dark Elf' : 'Humanoid / Elf'
            };
        }
        if (/\b(hobbit|halfling)\b/.test(lower)) {
            return {
                templateKey: 'char_male_rogue',
                scaleY: 0.72,
                scaleXZ: 0.90,
                weaponKey: 'ph_dagger',
                taxonomy: 'Humanoid / Halfling'
            };
        }
        if (/\b(samurai|ronin|kensei|ninja|shinobi|yakuza)\b/.test(lower)) {
            const isSamurai = /\b(samurai|ronin|kensei)\b/.test(lower);
            return {
                templateKey: 'char_male_ranger',
                modelTemplateKey: isSamurai ? 'bestiary_samurai' : undefined,
                scale: 1.02,
                weaponKey: 'ph_katana',
                taxonomy: 'Human / Samurai'
            };
        }
        if (!nonHumanoidGlyph && /\b(guard|soldier|veteran|mercenary|watchman|sentry|sergeant|lieutenant|captain|man-at-arms|kop)\b/.test(lower)) {
            const isVeteran = /\bveteran\b/.test(lower);
            return {
                templateKey: 'char_male_guard',
                scale: 1.02,
                weaponKey: isVeteran ? 'item_longsword' : null,
                _seedWeapons: isVeteran ? null : ['item_longsword', 'item_spear', 'ph_axe', 'ph_mace', 'ph_hammer'],
                _seedShields: ['ph_shield', 'item_shield_raven', 'item_shield_wooden', 'item_shield_metal'],
                taxonomy: 'Human / Guard'
            };
        }
        if (!nonHumanoidGlyph && /\b(paladin|knight|crusader|templar|champion|cavalier|defender|justiciar|lord|prince|king|warlord|berserker|barbarian|gladiator|weaponmaster)\b/.test(lower)) {
            const is2H = /\b(berserker|barbarian|warlord|weaponmaster)\b/.test(lower);
            return {
                templateKey: 'char_male_guard',
                scale: 1.04,
                _seedWeapons: is2H ? ['item_greatsword', 'ph_sledgehammer', 'ph_axe'] : ['item_longsword', 'ph_hammer', 'ph_mace', 'item_rune_blade'],
                _seedShields: is2H ? [null] : ['item_shield_raven', 'item_shield_metal', 'ph_shield'],
                taxonomy: 'Human / Warrior'
            };
        }
        if (/\b(rogue|thief|cutpurse|brigand|bandit|highwayman|assassin|mugger|outlaw|pirate|buccaneer|corsair|smuggler|prowler|stalker|pickpocket|burglar|filcher|footpad|ruffian)\b/i.test(lower)) {
            const isSquint = /squint-eyed/i.test(lower);
            return {
                templateKey: 'char_male_rogue',
                scale: 0.98,
                weaponKey: isSquint ? 'ph_dagger' : null,
                _seedWeapons: isSquint ? null : ['ph_dagger', 'ph_saber', 'ph_estoc', 'item_goblin_sword'],
                taxonomy: 'Human / Rogue'
            };
        }
        if (/\b(woman|maiden|lady|matron|barmaid|witch|hag|crone|enchantress|sorceress|priestess|gypsy|milkmaid|lass|girl|sister|queen|princess|duchess|nymph|oracle|nurse)\b/.test(lower)) {
            const isFemaleCaster = /\b(witch|hag|crone|enchantress|sorceress|priestess)\b/.test(lower);
            return {
                templateKey: 'char_female_peasant',
                modelTemplateKey: isFemaleCaster ? 'bestiary_sorceress' : undefined,
                gender: 'female',
                scale: 0.98,
                _seedWeapons: isFemaleCaster ? ['item_staff', 'ph_mace', 'item_wand'] : null,
                _tunicPalette: ['#7a684d', '#4d5d6b', '#5a6b4c', '#6e4f47', '#63566e'],
                taxonomy: isFemaleCaster ? 'Human / Priestess' : 'Human / Townsperson'
            };
        }
        if (/\b(priest|cleric|monk|abbot|friar|acolyte|prophet|zealot|inquisitor|bishop|druid|shaman|healer|mage|wizard|sorcerer|necromancer|archmage|conjurer|illusionist|enchanter|warlock|summoner|alchemist|magician|scholar|sage|cultist|demonologist|mystic|patriarch)\b/.test(lower)) {
            const isArcane = /\b(mage|wizard|sorcerer|necromancer|archmage|conjurer|illusionist|enchanter|warlock|summoner|alchemist|magician|scholar|sage|cultist|demonologist|mystic)\b/.test(lower);
            return {
                templateKey: 'char_male_priest',
                scale: 0.98,
                _seedWeapons: isArcane ? ['item_staff', 'item_wand', 'item_rod', 'ph_dagger'] : ['ph_mace', 'ph_hammer', 'item_morningstar', 'item_staff'],
                taxonomy: isArcane ? 'Human / Mage' : 'Human / Cleric'
            };
        }
        if (/\b(ranger|archer|bowman|marksman|hunter|huntsman|tracker|scout|forester|warden|woodsman|dar)\b/.test(lower)) {
            return {
                templateKey: 'char_male_ranger',
                scale: 1.0,
                _seedWeapons: ['item_bow', 'item_spear', 'ph_saber', 'ph_hatchet'],
                taxonomy: 'Human / Ranger'
            };
        }
        if (/\b(shopkeeper|merchant|trader|peddler|innkeeper|barkeep|steward|mayor|banker|bailiff|noble|aristocrat|courtier)\b/.test(lower)) {
            return {
                templateKey: 'char_male_peasant',
                scale: 1.0,
                taxonomy: 'Human / Merchant'
            };
        }
        if (/\b(peasant|villager|townsman|townsperson|citizen|commoner|farmer|laborer|miner|beggar|drunk|idiot|urchin|vagrant|leper|madman|lunatic|fool|jester|minstrel|bard|sailor|fencer|novice|initiate|apprentice|squint-eyed|mean-looking|scruffy|singing|blubbering|mangy|pitiful|battle-scarred|boil-covered|filthy)\b/.test(lower)) {
            const isBearded = /\b(farmer|miner|beggar|drunk|battle-scarred|elder|old|veteran|sailor)\b/.test(lower);
            const isHunched = /\b(leper|idiot|beggar|mangy|blubbering|pitiful|boil-covered)\b/.test(lower);
            const isUnarmed = /\b(idiot|leper|beggar|urchin|blubbering)\b/.test(lower);
            const isBeggarArchetype = /\b(beggar|leper|urchin|idiot|vagrant|mangy|pitiful|blubbering|boil-covered|filthy)\b/.test(lower);
            const isDrunkArchetype = !isBeggarArchetype && /\b(drunk|singing|bard|minstrel|jester|fool|madman|lunatic)\b/.test(lower);
            return {
                templateKey: isBearded ? 'char_male_peasant_bearded' : 'char_male_peasant',
                modelTemplateKey: isBeggarArchetype ? 'char_town_beggar' : (isDrunkArchetype ? 'char_town_drunk' : undefined),
                scale: 0.98,
                hunched: isHunched,
                weaponKey: null,
                _seedWeapons: isUnarmed ? null : ['item_staff_branch', 'ph_dagger', 'item_shovel', null],
                _tunicPalette: ['#7a684d', '#4d5d6b', '#5a6b4c', '#6e4f47', '#63566e'],
                taxonomy: 'Townsperson'
            };
        }

        return null;
    }

    // ---------------------------------------------------------------------------
    // 6. Master Bestiary Resolution Engine
    // ---------------------------------------------------------------------------
    function resolve(m, glyph, realm, colorHexOverride) {
        const normRealm = normalizeRealm(realm || (m && m.realm));
        const rawName = String((m && (m.race || m.name)) || '').trim();
        const g = (glyph || (m && m.glyph) || '?').trim() || '?';
        const attr = m && m.attr !== undefined ? m.attr : '';
        const colorHex = colorHexOverride || resolveColorHex(attr);

        // Tier 0: LRU Cache Lookup
        const sig = `${normRealm}|${rawName}|${g}|${attr}`;
        const seed = computeSeed(m);
        const cached = cacheGet(sig);
        if (cached) {
            return applyInstanceSeed(cached, seed);
        }

        let baseCfg = null;
        let sourceTier = 3;
        const cleanName = cleanMonsterName(rawName);
        const lower = cleanName.toLowerCase();

        // Tier 1: Pluggable Realm Manifest Overrides & Semantic Bridge Hints
        if (m && m.family) {
            const famMatch = matchUniversalSpecies(String(m.family).toLowerCase(), normRealm);
            if (famMatch) {
                baseCfg = Object.assign({}, famMatch);
                sourceTier = 1;
            }
        }

        if (!baseCfg && REALM_MANIFESTS[normRealm]) {
            const manifest = REALM_MANIFESTS[normRealm];
            if (manifest.exact && manifest.exact[lower]) {
                baseCfg = Object.assign({}, manifest.exact[lower]);
                sourceTier = 1;
            } else if (manifest.patterns) {
                const patterns = manifest.patterns;
                for (let i = 0; i < patterns.length; i++) {
                    if (patterns[i].regex.test(cleanName)) {
                        baseCfg = Object.assign({}, patterns[i].config);
                        sourceTier = 1;
                        break;
                    }
                }
            }
        }

        // Tier 2: Universal Morphological Species & Head-Noun Matcher
        if (!baseCfg && cleanName.length > 0) {
            const match = matchUniversalSpecies(lower, normRealm, glyph);
            if (match) {
                baseCfg = Object.assign({}, match);
                sourceTier = 2;

                // Apply automatic modifier scaling (skip if base template already oversized or boss-scaled)
                if ((baseCfg.scale || 1.0) < 1.25 && !baseCfg.isBoss) {
                    if (/\b(pup|little|small|young|baby|mini|tiny|scrawny|hatchling|cub)\b/.test(lower)) {
                        baseCfg.scale = Math.max(0.45, (baseCfg.scale || 1.0) * 0.80);
                    } else if (/\b(ancient|titan|emperor|dragon lord|great wyrm)\b/.test(lower)) {
                        baseCfg.scale = (baseCfg.scale || 1.0) * 1.32;
                    } else if (/\b(large|giant|great|dire|elder|master|king|lord|queen|alpha|chieftain|captain)\b/.test(lower)) {
                        baseCfg.scale = (baseCfg.scale || 1.0) * 1.18;
                    }
                }

                // Apply elemental emissive modulation if not already set
                if (!baseCfg.emissiveHex) {
                    if (/\b(fire|flame|flaming|hell|lava|magma|inferno|burning|incandescent|plasma|red|solar)\b/.test(lower) && /\b(hound|wolf|vortex|elemental|sphere|eye|dragon|drake|wyrm|golem|demon|spirit)\b/.test(lower)) {
                        baseCfg.emissiveHex = '#ff4500';
                    } else if (/\b(cold|frost|freezing|ice|winter|blizzard|arctic|white)\b/.test(lower) && /\b(hound|wolf|vortex|elemental|sphere|eye|dragon|drake|wyrm)\b/.test(lower)) {
                        baseCfg.emissiveHex = '#38bdf8';
                    } else if (/\b(energy|lightning|shocking|thunder|spark|storm|electric|blue)\b/.test(lower) && /\b(hound|wolf|vortex|elemental|sphere|eye|dragon|drake|wyrm)\b/.test(lower)) {
                        baseCfg.emissiveHex = '#fde047';
                    } else if (/\b(acid|venom|poison|toxic|green)\b/.test(lower) && /\b(hound|wolf|vortex|elemental|sphere|eye|dragon|drake|wyrm|ooze|blob|jelly)\b/.test(lower)) {
                        baseCfg.emissiveHex = '#a3e635';
                    } else if (/\b(aether|chaos|nether|mana|time|tindalos|ethereal|nexus)\b/.test(lower)) {
                        baseCfg.emissiveHex = '#c084fc';
                    }
                }
            }
        }

        // Tier 3: Isolated Realm-Contextual ASCII Glyph Fallback
        if (!baseCfg) {
            const realmTable = REALM_GLYPH_TABLES[normRealm] || REALM_GLYPH_TABLES['angband'];
            if (realmTable && realmTable[g]) {
                baseCfg = Object.assign({}, realmTable[g]);
                sourceTier = 3;
            } else if (REALM_GLYPH_TABLES['angband'][g]) {
                baseCfg = Object.assign({}, REALM_GLYPH_TABLES['angband'][g]);
                sourceTier = 3;
            } else {
                baseCfg = {
                    templateKey: 'bestiary_horror',
                    scale: 1.0,
                    taxonomy: 'Dungeon Creature'
                };
                sourceTier = 3;
            }
        }

        // CRITICAL VISUAL FIDELITY INVARIANT:
        // Only apply ASCII colorHex tinting to chromatic/elemental species (Dragons, Oozes, Jellies, Molds, Vortices, Elemental Hounds)
        // where `useAsciiTint: true` is set! Natural creatures (Wolves, Dogs, Foxes, Bears, Lions, Horses, Birds, Spiders, Humans, Undead, Orcs)
        // keep `tintHex: null` so their multi-material / PBR textures render with 100% authentic dark-fantasy PBR fidelity!
        if (baseCfg.useAsciiTint && !baseCfg.tintHex && colorHex) {
            baseCfg.tintHex = colorHex;
        } else if (!baseCfg.tintHex) {
            baseCfg.tintHex = null;
        }

        baseCfg.sourceTier = sourceTier;
        baseCfg.realm = normRealm;
        baseCfg.glyph = g;

        cacheSet(sig, Object.assign({}, baseCfg));
        return applyInstanceSeed(baseCfg, seed);
    }

    // ---------------------------------------------------------------------------
    // 7. Unified Inspection Taxonomy Helper
    // ---------------------------------------------------------------------------
    function resolveInspectionTaxonomy(m, realm) {
        if (!m) {
            return {
                coreType: 'Unknown',
                alignment: 'Neutral',
                typeLabel: 'Unknown',
                alignmentLabel: 'Neutral',
                isBoss: false,
                templateKey: 'bestiary_horror'
            };
        }

        const r = normalizeRealm(realm || m.realm);
        const resolved = resolve(m, m.glyph, r, m.attr);
        const rawName = cleanMonsterName(m.name || m.race || '');
        const lower = rawName.toLowerCase();
        const g = (m.glyph || '?').charAt(0);

        const isPet = Boolean(
            m.isPet || m.pet || m.friendly ||
            /\((?:tame|pet|friendly|companion)\)/i.test(m.name || '') ||
            (r === 'nethack' && /\b(little dog|small dog|large dog|dog|puppy|kitten|housecat|large cat|pony|horse|warhorse)\b/i.test(lower) && m.hostile !== true && m.is_hostile !== true)
        );

        const isTownNpc = (m.depth === 0 && r !== 'silq' && !m.hostile && !m.is_hostile && (g === 't' || /towns|citizen|urchin|mercenary|drunk|idiot|beggar|mayor|agent|shopkeeper|villager|peasant|sailor|veteran|tamer|bard|farmer maggot|woodsman|hobo/i.test(lower)));

        const isPeacefulNpc = Boolean(
            !isPet && (
                isTownNpc || m.peaceful || m.isPeaceful ||
                m.hostile === false || m.is_hostile === false ||
                /\((?:peaceful|unhostile|ally)\)/i.test(m.name || '') ||
                /\b(shopkeeper|izchak|aligned priest|temple priest|high priest|oracle|watchman|watch captain|guard)\b/i.test(lower)
            )
        );

        let alignmentLabel = resolved.alignment || 'Neutral';
        if (isPet) {
            alignmentLabel = 'Loyal Companion';
        } else if (isTownNpc) {
            alignmentLabel = 'Neutral (Town)';
        } else if (isPeacefulNpc) {
            alignmentLabel = 'Peaceful / Co-Aligned';
        } else if (!resolved.alignment) {
            if (/angel|archon|seraph|cherub|unicorn|valkyrie|ki-rin/i.test(lower)) {
                alignmentLabel = 'Good';
            } else if (/undead|skeleton|zombie|mummy|wraith|vampire|lich|ghost|demon|balrog|rauko|orc|troll|ogre|goblin|kobold|uruk|thief|bandit|brigand|cultist|dragon|wyrm/i.test(lower)) {
                alignmentLabel = 'Evil';
            } else {
                alignmentLabel = 'Neutral';
            }
        }

        const typeLabel = resolved.taxonomy || 'Dungeon Creature';
        const isBoss = Boolean(resolved.isBoss || m.unique || m.isBoss || /morgoth|sauron|ungoliant|gothmog|carcharoth|yendor|serpent of chaos|cyberdemon|cthulhu|orochi|shuten|vlad the impaler|medusa|croesus/i.test(rawName));

        return {
            coreType: typeLabel,
            alignment: alignmentLabel,
            typeLabel,
            alignmentLabel,
            isBoss,
            templateKey: resolved.templateKey
        };
    }

    // # ROOT-CAUSE: Export both window.MASTER_BESTIARY and window.MasterBestiary and provide describeVisualAnatomy(m, glyph, realm) so Chronicle & Tome Sketch prompts get exact 3D model anatomy descriptions.
    function describeVisualAnatomy(m, glyph, realm) {
        const res = resolve(m, glyph, realm);
        const tk = (res && res.templateKey) || '';
        const tax = (res && res.taxonomy) || 'Dungeon Creature';
        const name = cleanMonsterName((m && (m.name || m.race)) || '').toLowerCase();
        if (tk === 'bestiary_frost_construct' || /\b(ice monster|frost construct|ice construct|glacial construct)\b/i.test(name)) {
            return 'angular jagged crystalline ice-horror armored in frozen rime plates with glacial gauntlets, slit cyan visor, and razor ice spikes';
        }
        if (tk === 'bestiary_cockatrice' || /\b(cockatrice|chickatrice|pyrolisk)\b/i.test(name) || tk === 'bestiary_flamingo') {
            return 'scaled reptilian serpentine basilisk-drake with barbed crimson crest, hooked raptor beak, bat-winged talons, and sinister ember gaze';
        }
        if (tk === 'bestiary_yeti' || /\b(yeti|wendigo|abominable|sasquatch)\b/i.test(name)) {
            return 'towering hunched horned glacial frost-brute with jagged ivory fangs, heavy furrowed brow, broad clawed shoulders, and weathered frost fur';
        }
        if (/\b(shuten|oni)\b|酒呑童子/i.test(name)) {
            return 'towering horned crimson oni warlord clad in dark armor and gripping a heavy iron-spiked kanabo war-club';
        }
        if (/\byeek\b|イーク/i.test(name)) {
            return 'wretched hunched subterranean goblin-kin yeek clutching a notched iron dagger';
        }
        if (/\bsigmund\b/i.test(name)) {
            return 'sinister hooded reaper-mage clad in dark arcane vestments and wielding a long-hafted pole-scythe';
        }
        if (/\b(old man willow|huorn)\b/i.test(name) || tk === 'bestiary_treeman') {
            return 'ancient gnarled animated willow-treant with twisted root limbs, bark carapace, and hollow amber eyes';
        }
        if (tk === 'bestiary_werewolf' || /\b(werewolf|draugluin|lycanthrope)\b/i.test(name)) {
            return 'towering lupine werewolf predator with snarling jagged fangs, clawed hands, and matted shadow-fur';
        }
        if (tk === 'bestiary_hellhound' || /\b(hell hound|hellhound|cerberus)\b/i.test(name)) {
            return 'muscular obsidian hellhound wreathed in ember-lit jaws and glowing inferno eyes';
        }
        if (tk === 'bestiary_wolf' || /\b(carcharoth|huan|wolf|warg|frost hound|ice hound|cold hound|wild dog)\b/i.test(name)) {
            return 'fierce elongated predatory wolf with bared fangs, muscular haunches, and keen frost-lit eyes';
        }
        if (/\b(ainu|ainur|archon|planetar|maia|maiar|angel|valkyrie)\b/i.test(name)) {
            return 'radiant plate-armored celestial warrior wielding a rune-etched blade and winged shield';
        }
        if (/\b(little dog|small dog|large dog|dog|puppy|hound)\b/i.test(name) || tk === 'bestiary_husky') {
            return 'alert white-and-charcoal terrier/husky hound with pointed ears, curled tail, and four paws';
        }
        if (/\b(kitten|cat|housecat|large cat)\b/i.test(name)) {
            return 'sleek, agile feline cat with luminous eyes, whiskers, and upright tail';
        }
        if (/\b(pony|horse|warhorse)\b/i.test(name) || tk === 'bestiary_horse') {
            return 'sturdy, muscular equine steed with flowing mane and shod hooves';
        }
        if (/floating eye|eye/i.test(name) || tk === 'bestiary_eye') {
            return 'levitating disembodied spherical eyeball with a single hypnotic glowing iris';
        }
        if (/grid bug/i.test(name)) {
            return 'crackling neon-violet geometric grid-lined bug with glowing electric carapace';
        }
        if (/rust monster|aquator/i.test(name)) {
            return 'armadillo-shelled chitinous rust monster with two long feathery metal-sensing antennae and a propeller-tipped tail';
        }
        if (/mimic|xeroc/i.test(name)) {
            return 'tooth-lined shapeshifting mimic chest with pseudopods and glowing eyes';
        }
        if (tk === 'env_ooze_mound' || /jelly|ooze|slime|blob|pudding/i.test(name)) {
            return 'translucent, bubbling gelatinous ooze mound glistening on the stone floor';
        }
        if (tk === 'env_fungi_cluster' || /mold|mushroom|fungus|shrieker|spore/i.test(name)) {
            return 'bioluminescent subterranean fungal mushroom cluster sprouting from damp stone';
        }
        if (tk === 'bestiary_dragon') {
            return 'towering winged, horned wyrm with armoured scales and smoldering jaws';
        }
        return `${tax} (${tk.replace(/^(bestiary_|char_|obj_|env_|ph_)/, '').replace(/_/g, ' ')})`;
    }

    // ---------------------------------------------------------------------------
    // 8. Public API & Universal Module Export
    // ---------------------------------------------------------------------------
    const EXTRA_GLB_SPECS = Object.freeze({
        bestiary_clockwork: Object.freeze({ url: '/assets/models/monsters/bestiary/clockwork_owl.glb', fallbackKey: 'bestiary_owl', targetHeight: 1.35, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.45 }),
        bestiary_demon_skull: Object.freeze({ url: '/assets/models/monsters/bestiary/demon_skull.glb', fallbackKey: 'bestiary_skull', targetHeight: 1.25, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.35 }),
        bestiary_demon_lesser: Object.freeze({ url: '/assets/models/monsters/bestiary/balrog.glb', fallbackKey: 'bestiary_imp', targetHeight: 1.75, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.65 }),
        bestiary_minotaur_classic: Object.freeze({ url: '/assets/models/monsters/bestiary/minotaur.glb', fallbackKey: 'bestiary_minotaur', targetHeight: 1.68, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.65 }),
        bestiary_dwarf: Object.freeze({ url: '/assets/models/monsters/bestiary/dwarf.glb', fallbackKey: 'char_male_ranger', targetHeight: 1.42, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.35 }),
        bestiary_sorceress: Object.freeze({ url: '/assets/models/monsters/bestiary/sorceress.glb', fallbackKey: 'char_female_peasant', targetHeight: 1.72, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.35 }),
        bestiary_mummy: Object.freeze({ url: '/assets/models/monsters/bestiary/mummy.glb', fallbackKey: 'bestiary_zombie', targetHeight: 1.80, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.40 }),
        bestiary_banshee: Object.freeze({ url: '/assets/models/monsters/bestiary/siren_banshee.glb', fallbackKey: 'bestiary_wraith', targetHeight: 1.45, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.35 }),
        bestiary_mimic: Object.freeze({ url: '/assets/models/monsters/bestiary/mimic_chest.glb', fallbackKey: 'ph_chest', targetHeight: 0.92, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.35 }),
        bestiary_gargoyle: Object.freeze({ url: '/assets/models/monsters/bestiary/gargoyle.glb', fallbackKey: 'bestiary_statue', targetHeight: 1.85, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.55 }),
        bestiary_lich: Object.freeze({ url: '/assets/models/monsters/bestiary/lich_king.glb', fallbackKey: 'bestiary_wraith', targetHeight: 1.98, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.65 }),
        bestiary_archangel: Object.freeze({ url: '/assets/models/monsters/bestiary/archangel.glb', fallbackKey: 'char_valkyrie', targetHeight: 2.15, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.85 }),
        bestiary_samurai: Object.freeze({ url: '/assets/models/monsters/bestiary/samurai_red_mask.glb', fallbackKey: 'char_male_ranger', targetHeight: 1.82, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.45 }),
        bestiary_vampire: Object.freeze({ url: '/assets/models/monsters/bestiary/vampire_lord.glb', fallbackKey: 'char_male_priest', targetHeight: 1.92, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.65 }),
        bestiary_dark_elf: Object.freeze({ url: '/assets/models/monsters/bestiary/dark_elf_warrior.glb', fallbackKey: 'char_male_ranger', targetHeight: 1.84, isHeightOnly: true, yawOffset: 0, maxFootprint: 1.45 })
    });

    const MASTER_BESTIARY = {
        resolve,
        resolveInspectionTaxonomy,
        describeVisualAnatomy,
        registerRealm,
        cleanMonsterName,
        normalizeRealm,
        computeSeed,
        resolveColorHex,
        REALM_MANIFESTS,
        REALM_GLYPH_TABLES,
        EXTRA_GLB_SPECS,
        _cache
    };

    if (typeof root !== 'undefined') {
        root.MASTER_BESTIARY = MASTER_BESTIARY;
        root.MasterBestiary = MASTER_BESTIARY;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = MASTER_BESTIARY;
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
