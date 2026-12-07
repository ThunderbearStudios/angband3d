(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['exports'], factory);
    } else if (typeof exports === 'object' && typeof exports.nodeName !== 'string') {
        factory(exports);
    } else {
        root.MonsterAtlasResolver = {};
        factory(root.MonsterAtlasResolver);
    }
}(typeof self !== 'undefined' ? self : this, function (exports) {
    'use strict';

    const _atlasLowerCache = new WeakMap();

    /**
     * Resolve a monster name + glyph against a Shockbolt monster atlas.
     * Returns the atlas entry object, or null when routed to a 3D procedural equine
     * or when no atlas data is available.
     *
     * @param {object} atlas - Parsed monster_atlas.json ({ monsters, glyphs })
     * @param {string} name
     * @param {string} [glyph]
     * @param {object|Map} [cache] - Optional caller cache ({ lowerMap } or Map)
     * @returns {object|null}
     */
    function resolveMonsterAtlasEntry(atlas, name, glyph, cache) {
        if (!atlas) return null;
        const monsters = atlas.monsters;
        const glyphs = atlas.glyphs;
        if (!monsters && !glyphs) return null;

        const rawName = (name || '').trim();
        const lower = rawName.toLowerCase();

        // 1. Direct exact name lookup
        if (monsters && monsters[rawName]) {
            return monsters[rawName];
        }

        // 2. Equines / Mounts (horses, steeds, ponies, unicorns, pegasi, rideable mounts)
        // These are distinct 3D procedural quadrupeds and must NEVER resolve to
        // Uvatha the Horseman (a Nazgul) or glyph 'q' (which in vanilla atlas is a wolf).
        const isEquine = (/\b(horse|pony|steed|unicorn|pegasus|mare|stallion|mount)\b/i.test(lower) ||
                         lower.includes('馬') || lower.includes('ポニー') || lower.includes('ユニコーン') || lower.includes('ペガサス') ||
                         lower.includes('スレイプニル') || lower.includes('黒王号') || lower.includes('明の明星')) &&
                         !lower.includes('uvatha');
        if (isEquine) {
            return (monsters && (monsters['Wild horse'] || monsters['Horse'] || monsters['Pony'])) || null;
        }

        // 3. Case-insensitive & partial lookup
        if (monsters) {
            let lowerMap = (cache instanceof Map)
                ? cache
                : (cache && typeof cache === 'object' ? cache.lowerMap : _atlasLowerCache.get(atlas));
            if (!lowerMap || (cache instanceof Map && lowerMap.size === 0)) {
                if (!(cache instanceof Map)) lowerMap = new Map();
                for (const [k, v] of Object.entries(monsters)) {
                    lowerMap.set(k.toLowerCase(), v);
                }
                if (cache && typeof cache === 'object' && !(cache instanceof Map)) {
                    cache.lowerMap = lowerMap;
                } else if (!cache) {
                    _atlasLowerCache.set(atlas, lowerMap);
                }
            }
            if (lowerMap.has(lower)) {
                return lowerMap.get(lower);
            }

            for (const [k, v] of lowerMap.entries()) {
                if (k.length >= 4 && lower.includes(k)) {
                    return v;
                }
            }
        }

        // 4. Variant creature taxonomy & archetypes (Hengband, FrogComposBand, Sil-Q, OAngband)
        if (monsters) {
            if (lower.includes('samurai') || lower.includes('ninja') || lower.includes('ronin') || lower.includes('warrior') || lower.includes('guard')) {
                if (monsters['Novice warrior']) return monsters['Novice warrior'];
            }
            if (lower.includes('miko') || lower.includes('priest') || lower.includes('shrine maiden') || lower.includes('geisha')) {
                if (monsters['Novice priest']) return monsters['Novice priest'];
            }
            if (lower.includes('light') || lower.includes('sphere') || lower.includes('fireball') || lower.includes('orb')) {
                if (monsters['Will o\' the wisp']) return monsters['Will o\' the wisp'];
                if (monsters['Fire vortex']) return monsters['Fire vortex'];
            }
            if (lower.includes('sword') || lower.includes('blade') || lower.includes('axe') || lower.includes('polearm')) {
                if (monsters['Death sword']) return monsters['Death sword'];
                if (monsters['Novice warrior']) return monsters['Novice warrior'];
            }
            if (lower.includes('naga')) {
                if (monsters['Red naga']) return monsters['Red naga'];
                if (monsters['Spirit naga']) return monsters['Spirit naga'];
            }
            if (lower.includes('vortex')) {
                if (monsters['Fire vortex']) return monsters['Fire vortex'];
                if (monsters['Water vortex']) return monsters['Water vortex'];
            }
            if (lower.includes('coin') || lower.includes('copper') || lower.includes('silver') || lower.includes('gold')) {
                if (monsters['Creeping copper coins']) return monsters['Creeping copper coins'];
            }
            if (lower.includes('mold') || lower.includes('fungus') || lower.includes('mushroom') || lower.includes('growth')) {
                if (monsters['Hairy mold']) return monsters['Hairy mold'];
            }
            if (lower.includes('slime') || lower.includes('ooze') || lower.includes('jelly') || lower.includes('slug')) {
                if (monsters['Giant clear slime']) return monsters['Giant clear slime'];
            }
            if (lower.includes('skirmisher') || (lower.includes('orc') && (lower.includes('soldier') || lower.includes('warrior')))) {
                if (monsters['Cave orc']) return monsters['Cave orc'];
            }
            if (lower.includes('thrallmaster') || (lower.includes('orc') && (lower.includes('shaman') || lower.includes('curse')))) {
                if (monsters['Orc shaman']) return monsters['Orc shaman'];
            }
            if (lower.includes('grimhawk') || lower.includes('war-raven') || lower.includes('hawk') || lower.includes('crow')) {
                if (monsters['Crow']) return monsters['Crow'];
                if (monsters['War-raven']) return monsters['War-raven'];
            }
            if (lower.includes('mewlip')) {
                if (monsters['Ghost']) return monsters['Ghost'];
            }
            if (lower.includes('tanglethorn') || lower.includes('madthorn') || lower.includes('nightthorn') || lower.includes('thorn') || lower.includes('creeper')) {
                if (monsters['Hairy mold']) return monsters['Hairy mold'];
                if (monsters['Green mold']) return monsters['Green mold'];
                if (glyphs && glyphs['m']) return glyphs['m'];
            }
            if (lower.includes('cold-drake') || lower.includes('cold drake')) {
                if (monsters['Cold drake']) return monsters['Cold drake'];
            }
            if (lower.includes('fire-drake') || lower.includes('fire drake')) {
                if (monsters['Fire drake']) return monsters['Fire drake'];
            }
            if (lower.includes('glaurung')) {
                if (monsters['Glaurung, Father of the Dragons']) return monsters['Glaurung, Father of the Dragons'];
            }
            if (lower.includes('easterling') || lower.includes('thrall') || lower.includes('feanor') || lower.includes('luthien') || lower.includes('thingol') || lower.includes('beren') || lower.includes('maeglin') || lower.includes('turin')) {
                if (monsters['Novice warrior']) return monsters['Novice warrior'];
                if (monsters['<player>']) return monsters['<player>'];
            }
            if (lower.includes('nameless')) {
                if (monsters['Mind flayer']) return monsters['Mind flayer'];
                if (monsters['Red naga']) return monsters['Red naga'];
            }
            if (lower.includes('orc')) {
                if (lower.includes('archer') || lower.includes('scout') || lower.includes('sniper')) {
                    if (monsters['orc archer']) return monsters['orc archer'];
                }
                if (monsters['Cave orc']) return monsters['Cave orc'];
            }
            if (lower.includes('wolf') || lower.includes('warg') || lower.includes('hound')) {
                if (monsters['Wolf']) return monsters['Wolf'];
                if (monsters['Warg']) return monsters['Warg'];
            }
            if (lower.includes('spider')) {
                if (monsters['Giant spider']) return monsters['Giant spider'];
            }
            if (lower.includes('snake') || lower.includes('serpent') || lower.includes('viper')) {
                if (monsters['Pit viper']) return monsters['Pit viper'];
            }
            if (lower.includes('skeleton')) {
                if (monsters['Skeleton warrior']) return monsters['Skeleton warrior'];
            }
            if (lower.includes('zombie')) {
                if (monsters['Zombified orc']) return monsters['Zombified orc'];
            }
            if (lower.includes('troll')) {
                if (monsters['Cave troll']) return monsters['Cave troll'];
            }
            if (lower.includes('dragon') || lower.includes('drake')) {
                if (monsters['Young red dragon']) return monsters['Young red dragon'];
            }
            if (lower.includes('vampire')) {
                if (monsters['Vampire']) return monsters['Vampire'];
            }
            if (lower.includes('ghost') || lower.includes('wraith') || lower.includes('spectre')) {
                if (monsters['Ghost']) return monsters['Ghost'];
            }
        }

        // 5. Canonical Glyph fallback (100% coverage across all Angband & variant character symbols)
        let effectiveGlyph = (glyph || '').trim();
        if (!effectiveGlyph || effectiveGlyph === '?') {
            if (lower.includes('orc') || lower.includes('snaga') || lower.includes('uruk') || lower.includes('goblin')) effectiveGlyph = 'o';
            else if (lower.includes('horse') || lower.includes('pony') || lower.includes('steed') || lower.includes('unicorn') || lower.includes('pegasus') || lower.includes('馬') || lower.includes('ポニー')) effectiveGlyph = 'q';
            else if (lower.includes('wolf') || lower.includes('hound') || lower.includes('warg')) effectiveGlyph = 'C';
            else if (lower.includes('spider') || lower.includes('scorpion')) effectiveGlyph = 'S';
            else if (lower.includes('snake') || lower.includes('serpent') || lower.includes('viper') || lower.includes('naga')) effectiveGlyph = 'J';
            else if (lower.includes('troll') || lower.includes('ogre')) effectiveGlyph = 'T';
            else if (lower.includes('dragon') || lower.includes('drake')) effectiveGlyph = 'd';
            else if (lower.includes('hawk') || lower.includes('bird') || lower.includes('bat') || lower.includes('crow')) effectiveGlyph = 'b';
            else if (lower.includes('skeleton')) effectiveGlyph = 's';
            else if (lower.includes('zombie') || lower.includes('ghoul') || lower.includes('mummy')) effectiveGlyph = 'z';
            else if (lower.includes('ghost') || lower.includes('wraith') || lower.includes('spectre')) effectiveGlyph = 'G';
            else if (lower.includes('thrall') || lower.includes('easterling') || lower.includes('human') || lower.includes('elf')) effectiveGlyph = '@';
        }

        if (glyphs && effectiveGlyph && glyphs[effectiveGlyph]) {
            return glyphs[effectiveGlyph];
        }

        // Expanded glyph aliases for symbols not directly present in atlas.glyphs
        if (monsters && effectiveGlyph) {
            const glyphAliases = {
                '@': monsters['<player>'] || monsters['Novice warrior'],
                'D': monsters['Ancient red dragon'] || monsters['Cold drake'],
                'A': monsters['Angel'],
                '&': monsters['Hairy mold'] || monsters['Green mold'] || (glyphs && glyphs['m']) || (glyphs && glyphs['u']),
                'N': monsters['Red naga'] || monsters['Mind flayer'],
                'n': monsters['Red naga'] || monsters['Mind flayer'],
                '*': monsters['Fire vortex'] || monsters['Will o\' the wisp'] || (glyphs && glyphs['v']),
                '|': monsters['Novice warrior'] || (glyphs && glyphs['p']),
                '(': monsters['Novice rogue'] || (glyphs && glyphs['p']),
                '[': monsters['Iron golem'] || (glyphs && glyphs['g']),
                ']': monsters['Iron golem'] || (glyphs && glyphs['g']),
                '?': monsters['Ghost'] || (glyphs && glyphs['G']),
                '!': monsters['Giant clear slime'] || (glyphs && glyphs['j']),
                '$': monsters['Creeping copper coins'] || (glyphs && glyphs['m']),
                '#': monsters['Stone golem'] || (glyphs && glyphs['g']),
                ',': monsters['Hairy mold'] || (glyphs && glyphs['m']),
                '.': monsters['Giant clear slime'] || (glyphs && glyphs['j']),
                '~': monsters['Giant salamander'] || (glyphs && glyphs['R'])
            };
            if (glyphAliases[effectiveGlyph]) {
                return glyphAliases[effectiveGlyph];
            }
        }

        // Absolute fallback: Generic creature glyph or novice adventurer (guarantees 100% bestiary coverage)
        return (glyphs && glyphs['o']) || (monsters && monsters['<player>']) || null;
    }

    exports.resolveMonsterAtlasEntry = resolveMonsterAtlasEntry;
}));
