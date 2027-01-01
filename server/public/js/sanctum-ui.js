/**
 * sanctum-ui.js — Path-of-Exile-Style Obsidian & Brass Character Sanctum
 *
 * Pure DOM creation (zero innerHTML/outerHTML/insertAdjacentHTML — CWE-79 clean)
 * and crisp inline SVGs (zero emoji — UI-DARK-01 compliant).
 * Integrates live with SanctumPaperdoll (single-renderer setScissor 3D hero),
 * ItemSheet engine/verb helpers, and CommandPalette across all 9 realms.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.SanctumUI = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';

    const SVGS = Object.freeze({
        crest: ['M12 2L4 5v6c0 5.5 3.4 10.2 8 11.9 4.6-1.7 8-6.4 8-11.9V5l-8-3zm0 4l4 2v3c0 3.2-1.7 6-4 7.3C9.7 17 8 14.2 8 11V8l4-2z'],
        sword: ['M14.5 17.5L3 6V3h3l11.5 11.5', 'M13 19l6-6', 'M16 16l4 4', 'M19 21l2-2'],
        bow: ['M5 19c4-10 8-14 14-14', 'M5 19L19 5', 'M15 5h4v4'],
        ring: ['M12 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M9 6l3-3 3 3'],
        amulet: ['M7 3h10l-5 6-5-6z', 'M12 10a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'],
        light: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3z'],
        armor: ['M12 3l4 3 4-1-2 5v11H6V10L4 5l4 1 4-3z'],
        cloak: ['M8 3h8l4 17-8-2-8 2L8 3z'],
        helm: ['M5 14a7 7 0 0 1 14 0v5H5v-5z', 'M9 14v5', 'M15 14v5'],
        hands: ['M7 11V6a1 1 0 0 1 2 0v4', 'M11 10V4a1 1 0 0 1 2 0v6', 'M15 10V5a1 1 0 0 1 2 0v6', 'M7 11l-1 4 2 6h8l2-6V9'],
        feet: ['M7 4v9l-2 5h14v-3l-5-2V4H7z'],
        shield: ['M12 3l8 3v6c0 5-3.3 8.8-8 10-4.7-1.2-8-5-8-10V6l8-3z'],
        spell: ['M12 2l2.2 6.6L21 9l-5.4 4 2 6.8L12 16l-5.6 3.8 2-6.8L3 9l6.8-.4L12 2z'],
        stats: ['M4 19h16', 'M7 15v-4', 'M12 15V7', 'M17 15v-6'],
        cmd: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
        pack: ['M6 7h12v13H6z', 'M9 7V5a3 3 0 0 1 6 0v2'],
        crt: ['M3 4h18v12H3z', 'M8 20h8', 'M12 16v4'],
        close: ['M6 6l12 12', 'M18 6L6 18'],
        audio: ['M11 5L6 9H2v6h4l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M18.5 6a8.5 8.5 0 0 1 0 12']
    });

    const RESIST_DEFS = Object.freeze([
        ['acid', 'Acid'], ['elec', 'Elec'], ['fire', 'Fire'], ['cold', 'Cold'],
        ['pois', 'Pois'], ['lite', 'Lite'], ['dark', 'Dark'], ['sound', 'Sound'],
        ['shard', 'Shard'], ['nexus', 'Nexus'], ['neth', 'Neth'], ['chaos', 'Chaos'], ['disen', 'Disen']
    ]);

    const FLAG_DEFS = Object.freeze([
        ['free_act', 'FA'], ['see_invis', 'SI'], ['hold_life', 'Hold'], ['telepathy', 'ESP'],
        ['regen', 'Regen'], ['feather', 'Feather'], ['slow_digest', 'SlowDig'], ['aggravate', 'Aggro'],
        ['rconf', 'Conf'], ['rblind', 'Blind'], ['reflect', 'Reflect']
    ]);

    const SILQ_SKILLS = Object.freeze([
        ['mel', 'Melee'], ['arc', 'Archery'], ['evn', 'Evasion'], ['stl', 'Stealth'],
        ['per', 'Perception'], ['wil', 'Will'], ['smt', 'Smithing'], ['sng', 'Song']
    ]);

    const TABS = Object.freeze([
        { id: 'gear', label: 'Gear & Pack', kbd: '1', icon: 'armor' },
        { id: 'stats', label: 'Stats', kbd: '2', icon: 'stats' },
        { id: 'spells', label: 'Spells & Skills', kbd: '3', icon: 'spell' },
        { id: 'floor', label: 'Quiver & Floor', kbd: '4', icon: 'pack' },
        { id: 'commands', label: 'Commands', kbd: '5', icon: 'cmd' }
    ]);

    const SOCKET_DEFS = Object.freeze([
        { id: 'melee', label: 'Main Hand', col: 'left', icon: 'sword', hints: ['wielding', 'weapon', 'melee', 'right hand', 'blade', 'axe', 'mace', 'pike', 'scalpel', 'staff'] },
        { id: 'light', label: 'Light', col: 'left', icon: 'light', hints: ['light', 'torch', 'lantern', 'phial'] },
        { id: 'cloak', label: 'Cloak', col: 'left', icon: 'cloak', hints: ['cloak', 'about body', 'mantle'] },
        { id: 'head', label: 'Head', col: 'left', icon: 'helm', hints: ['head', 'helm', 'crown', 'hat', 'cap'] },
        { id: 'hands', label: 'Hands', col: 'left', icon: 'hands', hints: ['hands', 'glove', 'gauntlet', 'cestus'] },
        { id: 'ring1', label: 'Left Ring', col: 'left', icon: 'ring', hints: ['left hand', 'on finger', 'ring'] },
        { id: 'bow', label: 'Ranged', col: 'right', icon: 'bow', hints: ['shooting', 'bow', 'sling', 'xbow', 'launcher'] },
        { id: 'shield', label: 'Off-Hand', col: 'right', icon: 'shield', hints: ['off-hand', 'off_hand', 'shield', 'buckler', 'targe', 'secondary'] },
        { id: 'body', label: 'Body Armor', col: 'right', icon: 'armor', hints: ['body', 'armor', 'armour', 'mail', 'robe'] },
        { id: 'amulet', label: 'Amulet', col: 'right', icon: 'amulet', hints: ['neck', 'amulet', 'collar', 'torc'] },
        { id: 'feet', label: 'Feet', col: 'right', icon: 'feet', hints: ['feet', 'boot', 'greave', 'sandal'] },
        { id: 'ring2', label: 'Right Ring', col: 'right', icon: 'ring', hints: ['right hand', 'ring'] }
    ]);

    const SOCKET_CAMERA_PRESETS = Object.freeze({
        head: 'head',
        helm: 'head',
        amulet: 'head',
        body: 'upper',
        armor: 'upper',
        cloak: 'upper',
        light: 'upper',
        shield: 'upper',
        melee: 'hands',
        weapon: 'hands',
        bow: 'hands',
        hands: 'hands',
        gloves: 'hands',
        ring1: 'hands',
        ring2: 'hands',
        ring_l: 'hands',
        ring_r: 'hands',
        feet: 'feet',
        boots: 'feet'
    });

    function resolveSocketCameraPreset(slotId) {
        if (!slotId) return 'full';
        return SOCKET_CAMERA_PRESETS[String(slotId).toLowerCase()] || 'full';
    }

    function applyPaperdollCameraPreset(preset) {
        _state.camPreset = preset || 'full';
        const pd = getPaperdoll();
        if (pd && typeof pd.setCameraPreset === 'function') pd.setCameraPreset(_state.camPreset);
    }

    const _state = {
        open: false,
        tab: 'gear',
        subTab: 'pack',
        category: 'all',
        sortMode: 'slot',
        search: '',
        cmdSearch: '',
        selectedSlotId: 'melee',
        selectedIndex: 0,
        inspSource: 'pack',
        camPreset: 'full',
        dragPayload: null,
        frame: null,
        realm: 'angband',
        lastDigest: '',
        pendingActionUntil: 0,
        invokerEl: null
    };

    let _rootEl = null;
    let _refs = null;
    let _stageEl = null;
    let _tipEl = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function clearEl(node) {
        while (node && node.firstChild) node.removeChild(node.firstChild);
    }

    function svgEl(iconKey, size, className) {
        const s = size || 16;
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', String(s));
        svg.setAttribute('height', String(s));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.85');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        if (className) svg.setAttribute('class', className);
        const paths = SVGS[iconKey] || SVGS.pack;
        for (let i = 0; i < paths.length; i++) {
            const p = document.createElementNS(SVG_NS, 'path');
            p.setAttribute('d', paths[i]);
            svg.appendChild(p);
        }
        return svg;
    }

    function getApp() { return (root && root.__app) || {}; }
    function getItemSheet() { return (root && root.ItemSheet) || null; }
    function getCommandPalette() { return (root && root.CommandPalette) || null; }
    function getPaperdoll() { return (root && root.SanctumPaperdoll) || null; }
    function getRealmKeys() { return (root && root.RealmKeys) || null; }
    function getNormalizer() { return (root && root.RealmFrameNormalizer) || null; }

    function sendKey(spec) {
        const app = getApp();
        if (app.network && typeof app.network.sendKey === 'function') {
            app.network.sendKey(spec);
            return true;
        }
        return false;
    }

    function dispatchIntent(intent, fallbackKeys) {
        const app = getApp();
        if (app.dispatcher && typeof app.dispatcher.run === 'function') {
            return app.dispatcher.run(intent, { realm: _state.realm });
        }
        if (Array.isArray(fallbackKeys) && fallbackKeys.length > 0 && fallbackKeys[0]) {
            return sendKey(fallbackKeys[0]);
        }
        if (typeof fallbackKeys === 'string' && fallbackKeys) return sendKey(fallbackKeys);
        return false;
    }

    function validItemKey(it) {
        if (!it) return '';
        const k = it.letter || it.key;
        if (typeof k !== 'string') return '';
        const t = k.trim();
        return t.length === 1 ? t : '';
    }

    function itemWeightLb(it) {
        if (!it) return 0;
        if (Number.isFinite(it.weightLb)) return it.weightLb;
        if (Number.isFinite(it.weight)) return Math.round((it.weight / 10) * 10) / 10;
        return 0;
    }

    function formatComparison(cmp, eqList, item) {
        if (!cmp) return null;
        if (cmp.summary) return cmp;
        const delta = Number(cmp.delta);
        if (!Number.isFinite(delta) && !cmp.wtLb) return null;
        const metric = cmp.metric || 'Stat';
        const sign = delta > 0 ? '+' : '';
        const parts = [];
        if (Number.isFinite(delta) && delta !== 0) parts.push(`${sign}${delta} ${metric}`);
        else if (Number.isFinite(delta)) parts.push(`= ${metric}`);
        if (Number.isFinite(cmp.wtDelta) && cmp.wtDelta !== 0) {
            parts.push(`${cmp.wtDelta > 0 ? '+' : ''}${cmp.wtDelta} lb`);
        }
        let eqName = '';
        const is = getItemSheet();
        if (is && typeof is.resolveEquipSlotCategory === 'function' && Array.isArray(eqList) && item) {
            const cat = is.resolveEquipSlotCategory(item, item.name, _state.realm);
            const eqMatch = cat ? eqList.find((e) => e && is.resolveEquipSlotCategory(e, e.name, _state.realm) === cat) : null;
            if (eqMatch) eqName = String(eqMatch.name || eqMatch.dname || '');
        }
        return {
            metric, delta, wtLb: cmp.wtLb || null, wtDelta: cmp.wtDelta || 0,
            isBetter: delta > 0 ? true : (delta < 0 ? false : null),
            summary: parts.join(' | '),
            eqName,
            detail: `${eqName ? `vs ${eqName}: ` : ''}${parts.join(' | ')}`
        };
    }

    function getPlayer(frame) {
        const f = frame || _state.frame || getApp().lastFrame || null;
        return (f && f.player) ? f.player : {};
    }

    function resolveItemCategory(item) {
        if (!item) return 'tools';
        const g = String(item.glyph || item.c || '');
        const s = String(item.name || item.desc || '').toLowerCase();
        if (/[!?~_,]/.test(g) || /\b(potion|scroll|food|ration|bread|lembas|mushroom|herb|flask)\b/.test(s)) return 'consumables';
        if (/\b(spellbook|prayer book|book of|tome|codex|manual|handbook|incantation|necronomicon|ritual)\b/.test(s)) return 'tools';
        const is = getItemSheet();
        if (is && typeof is.resolveEquipSlotCategory === 'function') {
            const cat = String(is.resolveEquipSlotCategory(item, item.name, _state.realm) || '').toLowerCase();
            if (cat === 'melee' || cat === 'bow' || cat === 'weapon' || cat === 'ammo') return 'weapons';
            if (cat === 'body' || cat === 'cloak' || cat === 'head' || cat === 'hands' || cat === 'feet' || cat === 'shield' || cat === 'armor') return 'armor';
            if (cat === 'ring' || cat === 'amulet' || cat === 'jewelry') return 'jewelry';
            if (cat === 'light') return 'tools';
        }
        return 'tools';
    }

    function resolveRealmVerbKey(verbId, item, fallbackKey) {
        const rk = getRealmKeys();
        const r = _state.realm;
        let id = verbId;
        if (id === 'equip' && item) {
            const is = getItemSheet();
            const cat = (is && typeof is.resolveEquipSlotCategory === 'function')
                ? String(is.resolveEquipSlotCategory(item, item.name, r) || '').toLowerCase()
                : '';
            if (cat === 'ring' || cat === 'amulet') id = 'puton';
            else if (cat === 'body' || cat === 'cloak' || cat === 'head' || cat === 'hands' || cat === 'feet' || cat === 'shield') id = 'wear';
            else id = 'wield';
        }
        const rkVal = (rk && typeof rk.realmKey === 'function') ? rk.realmKey(id, r) : '';
        if (rkVal && rkVal !== '-') return rkVal;
        if (id === 'takeoff') return r === 'silq' ? 'r' : ((r === 'nethack' || r === 'dcss' || r === 'brogue' || r === 'rogue' || r === 'ryod') ? 'T' : 't');
        if (id === 'puton') return (r === 'nethack' || r === 'dcss' || r === 'rogue' || r === 'ryod') ? 'P' : 'w';
        if (id === 'wear') return (r === 'nethack' || r === 'dcss' || r === 'brogue' || r === 'rogue' || r === 'ryod') ? 'W' : 'w';
        return fallbackKey || 'w';
    }

    function resolveUnequipVerb(item, fallbackKey) {
        const is = getItemSheet();
        const r = _state.realm;
        const cat = (is && typeof is.resolveEquipSlotCategory === 'function' && item)
            ? String(is.resolveEquipSlotCategory(item, item.name, r) || '').toLowerCase()
            : '';
        if ((cat === 'ring' || cat === 'amulet') && (r === 'nethack' || r === 'dcss' || r === 'rogue' || r === 'ryod')) {
            return { id: 'remove', key: resolveRealmVerbKey('remove', item, 'R') };
        }
        return { id: 'takeoff', key: resolveRealmVerbKey('takeoff', item, fallbackKey || 't') };
    }

    function detectRarityClass(item) {
        if (!item) return '';
        const attr = Number(item.attr || item.color || 0);
        const s = String(item.name || item.desc || '').toLowerCase();
        if (item.cursed || /\bcursed\b/.test(s)) return 'rarity-cursed';
        if (item.artifact || /'[A-Z]/.test(String(item.name || '')) || /\b(of power|the one|ringil|anduril|glamdring|morgoth)\b/.test(s)) return 'rarity-artifact';
        if (item.ego || /\+\d|\(\+\d|\bof\s+[a-z]{3,}/.test(s) || attr === 6 || attr === 11) return 'rarity-magic';
        return '';
    }

    function buildHeroStatsVm(frame, realm) {
        const p = getPlayer(frame);
        const r = String(realm || (frame && frame.realm) || 'angband').toLowerCase();
        const norm = getNormalizer();
        const depth = Number((frame && frame.depth) ?? p.depth ?? 0);
        const hpMax = p.hp_max ?? p.maxHp ?? p.max_hp ?? p.mhp ?? '?';
        const spMax = p.sp_max ?? p.maxSp ?? p.max_sp ?? p.msp ?? p.sp;
        const hp = `${p.hp ?? '?'} / ${hpMax}`;
        const spVal = p.sp !== undefined ? `${p.sp}/${spMax ?? p.sp}` : null;
        const cells = [
            { k: 'LVL', v: String(p.lev ?? p.level ?? 1) },
            { k: 'HP', v: hp }
        ];
        if (spVal !== null) cells.push({ k: 'SP', v: spVal });
        cells.push({ k: 'AC', v: String(p.ac ?? p.armour ?? 0) });

        const statsObj = norm ? norm.extractStatsObject(p, r) : (p.stats && typeof p.stats === 'object' ? p.stats : null);
        const skillsObj = norm ? norm.extractSkillsObject(p) : null;
        if (r === 'silq' && (p.melee !== undefined || p.evasion !== undefined || (skillsObj && Object.keys(skillsObj).length > 0))) {
            const sk = skillsObj || {};
            const pairs = [['MEL', sk.mel ?? p.melee], ['ARC', sk.arc ?? p.archery], ['EVN', sk.evn ?? p.evasion], ['STL', sk.stl ?? p.stealth], ['PER', sk.per ?? p.perception], ['WIL', sk.wil ?? p.will]];
            for (let i = 0; i < pairs.length; i++) {
                if (pairs[i][1] !== undefined) cells.push({ k: pairs[i][0], v: String(pairs[i][1]) });
            }
        } else {
            const labels = r === 'nethack' ? ['STR', 'INT', 'WIS', 'DEX', 'CON', 'CHA'] : (r === 'silq' ? ['STR', 'DEX', 'CON', 'GRA'] : ['STR', 'INT', 'WIS', 'DEX', 'CON', 'CHR']);
            for (let i = 0; i < labels.length; i++) {
                const lk = labels[i].toLowerCase();
                const raw = (statsObj && statsObj[lk] !== undefined) ? statsObj[lk] : p[lk];
                const formatted = norm ? norm.formatStatValue(raw, r) : (raw !== undefined && raw !== null ? String(raw) : '');
                if (formatted) cells.push({ k: labels[i], v: formatted });
            }
        }
        const usesFeet = (r === 'angband' || r === 'frogcomposband' || r === 'hengband' || r === 'silq');
        cells.push({ k: depth === 0 ? 'LOC' : 'DLVL', v: depth === 0 ? 'Town' : (usesFeet ? `${depth * 50}ft` : `Dlvl ${depth}`) });
        return {
            title: String(p.name || 'Wanderer'),
            subtitle: [p.race || '', p.class || p.klass || '', r.toUpperCase()].filter(Boolean).join(' - '),
            gold: Number(p.au ?? p.gold ?? 0),
            cells
        };
    }

    function classifySocketForItem(item, usedIds, realm) {
        const slotHint = String(item.slot_name || item.slotName || item.slot || item.slotLabel || item.where || '').toLowerCase();
        const nameHint = String(item.name || item.desc || '').toLowerCase();
        const combined = `${slotHint} ${nameHint}`;
        // Always classify explicit rings first (never matching "ring mail" body armor!)
        if (/\bring(?!\s*mail)\b|\bfinger\b/.test(combined)) {
            if (/right/.test(slotHint) && !usedIds.has('ring2')) return 'ring2';
            if (!usedIds.has('ring1')) return 'ring1';
            if (!usedIds.has('ring2')) return 'ring2';
        }
        // Consult ItemSheet canonical slot classifier before loose string hints (fixes FrogComposband Right Hand & Rogue ring mail)
        const is = getItemSheet();
        if (is && typeof is.resolveEquipSlotCategory === 'function') {
            const cat = String(is.resolveEquipSlotCategory(item, item.name, realm || _state.realm) || '').toLowerCase();
            const catMap = { melee: 'melee', weapon: 'melee', bow: 'bow', light: 'light', cloak: 'cloak', head: 'head', hands: 'hands', gloves: 'hands', feet: 'feet', boots: 'feet', shield: 'shield', body: 'body', amulet: 'amulet' };
            const mapped = catMap[cat];
            if (mapped && !usedIds.has(mapped)) return mapped;
        }
        for (let i = 0; i < SOCKET_DEFS.length; i++) {
            const def = SOCKET_DEFS[i];
            if (def.id === 'ring1' || def.id === 'ring2') continue;
            if (def.id === 'shield' && slotHint === 'arm' && !usedIds.has('shield')) return 'shield';
            for (let h = 0; h < def.hints.length; h++) {
                if (combined.includes(def.hints[h]) && !usedIds.has(def.id)) return def.id;
            }
        }
        return null;
    }

    function getPlayerEquip(player) {
        if (!player) return [];
        if (Array.isArray(player.equipment)) return player.equipment;
        if (Array.isArray(player.equip)) return player.equip;
        return [];
    }

    function resolveEquipSlots(player, realm) {
        const equip = getPlayerEquip(player);
        const r = String(realm || 'angband').toLowerCase();
        const assigned = new Map();
        const extras = [];
        for (let i = 0; i < equip.length; i++) {
            const it = equip[i];
            if (!it) continue;
            const sid = classifySocketForItem(it, assigned, r);
            if (sid) assigned.set(sid, it);
            else extras.push(it);
        }
        const sockets = SOCKET_DEFS.map((d) => ({
            id: d.id,
            label: d.label,
            col: d.col,
            icon: d.icon,
            item: assigned.get(d.id) || null
        }));
        return { sockets, extras, realm: r };
    }

    function buildSpellsVm(frame, realm, overrideSpells) {
        const r = String(realm || (frame && frame.realm) || 'angband').toLowerCase();
        const p = getPlayer(frame);
        const app = getApp();
        const rk = getRealmKeys();
        const raw = Array.isArray(overrideSpells) ? overrideSpells
            : (Array.isArray(p.spells) ? p.spells : (Array.isArray(app.lastSpells) ? app.lastSpells : []));
        const items = raw.map((sp, idx) => ({
            key: String(sp.key || sp.letter || (idx < 26 ? String.fromCharCode(97 + idx) : '')),
            name: String(sp.name || sp.desc || `Ability ${idx + 1}`),
            level: sp.level ?? sp.lev ?? '',
            cost: sp.mana ?? sp.cost ?? sp.sp ?? '',
            fail: sp.fail ?? '',
            info: String(sp.info || sp.effect || sp.status || ''),
            bookKey: sp.bookKey || sp.book || '',
            realm: r
        }));

        const castK = (rk && typeof rk.realmKey === 'function' && rk.realmKey('cast', r)) || 'm';
        const browseK = (rk && typeof rk.realmKey === 'function' && rk.realmKey('browse', r)) || 'b';
        const studyK = (rk && typeof rk.realmKey === 'function' && rk.realmKey('study', r)) || 'G';
        const prayK = (rk && typeof rk.realmKey === 'function') ? rk.realmKey('pray', r) : null;
        const powerK = (rk && typeof rk.realmKey === 'function') ? rk.realmKey('power', r) : null;
        let actions;
        if (r === 'silq') {
            actions = [
                { id: 'song', label: 'Sing Song', key: 's' },
                { id: 'smith', label: 'Smith Craft', key: '0' },
                { id: 'abilities', label: 'Abilities', key: 'tab' }
            ];
        } else if (r === 'brogue') {
            actions = [
                { id: 'apply', label: 'Apply Staff / Charm', key: 'a' },
                { id: 'zap', label: 'Zap Wand', key: 'a' },
                { id: 'throw', label: 'Throw Item', key: 't' }
            ];
        } else if (r === 'rogue') {
            actions = [
                { id: 'quaff', label: 'Quaff Potion', key: 'q' },
                { id: 'read', label: 'Read Scroll', key: 'r' },
                { id: 'zap', label: 'Zap Wand / Staff', key: 'z' }
            ];
        } else if (r === 'dcss') {
            actions = [
                { id: 'cast', label: 'Cast Spell', key: 'z' },
                { id: 'study', label: 'Memorize', key: 'M' },
                { id: 'power', label: 'Use Ability', key: 'a' },
                { id: 'evoke', label: 'Evoke Item', key: 'V' }
            ];
        } else if (r === 'nethack') {
            actions = [
                { id: 'cast', label: 'Cast Spell', key: 'Z' },
                { id: 'apply', label: 'Apply / Invoke', key: 'a' },
                { id: 'zap', label: 'Zap Wand', key: 'z' },
                { id: 'pray', label: 'Pray at Altar', key: '#pray' }
            ];
        } else if (r === 'ryod') {
            actions = [
                { id: 'cast', label: 'Cast / Invoke', key: 'm' },
                { id: 'study', label: 'Memorize Tome', key: 'M' },
                { id: 'activate', label: 'Use Ability', key: 'a' },
                { id: 'pray', label: 'Pray / Channel', key: 'p' }
            ];
        } else {
            actions = [
                { id: 'cast', label: 'Cast / Evoke', key: castK },
                { id: 'study', label: 'Study Tome', key: studyK },
                { id: 'browse', label: 'Browse Book', key: browseK },
                ...(powerK ? [{ id: 'power', label: 'Use Power', key: powerK }] : []),
                ...(prayK ? [{ id: 'pray', label: 'Pray / Channel', key: prayK }] : [])
            ];
        }
        const books = [];
        if (r === 'angband' || r === 'frogcomposband' || r === 'hengband' || r === 'ryod') {
            const inv = Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : []);
            for (let i = 0; i < inv.length; i++) {
                const it = inv[i];
                if (!it) continue;
                const nm = String(it.name || it.dname || it.label || '');
                const tv = Number(it.tval) || 0;
                const isBook = /\b(book|tome|grimoire|manual|hymnal|songbook|codex|ritual)\b/i.test(nm) ||
                    /(魔法書|仙術書|経典|教本|『[^』]+』)/.test(nm) ||
                    (r === 'angband' ? (tv >= 30 && tv <= 34) : (tv >= 90 && tv <= 115));
                if (isBook) {
                    books.push({
                        key: validItemKey(it) || String.fromCharCode(97 + i),
                        name: nm,
                        tval: tv
                    });
                }
            }
        }
        const arcaneTools = [];
        if (r === 'brogue' || r === 'rogue') {
            const inv = Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : []);
            for (let i = 0; i < inv.length; i++) {
                const it = inv[i];
                if (!it) continue;
                const nm = String(it.name || it.dname || it.label || '');
                const g = String(it.glyph || it.c || '');
                const isTool = g === '!' || g === '?' || g === '/' || g === '\\' || g === '=' ||
                    /\b(staff|charm|wand|rod|potion|scroll)\b/i.test(nm);
                if (isTool) {
                    let verb = 'apply';
                    let verbKey = 'a';
                    if (g === '!' || /\bpotion\b/i.test(nm)) { verb = 'quaff'; verbKey = 'q'; }
                    else if (g === '?' || /\bscroll\b/i.test(nm)) { verb = 'read'; verbKey = 'r'; }
                    else if (r === 'rogue' && /\b(wand|staff)\b/i.test(nm)) { verb = 'zap'; verbKey = 'z'; }
                    else if (r === 'brogue' && /\bwand\b/i.test(nm)) { verb = 'zap'; verbKey = 'a'; }
                    else if (r === 'brogue' && /\b(staff|charm)\b/i.test(nm)) { verb = 'apply'; verbKey = 'a'; }
                    arcaneTools.push({
                        key: validItemKey(it) || String.fromCharCode(97 + i),
                        name: nm,
                        verb,
                        verbKey
                    });
                }
            }
        }
        const silqSkills = (r === 'silq') ? (() => {
            const norm = getNormalizer();
            const sk = (norm && typeof norm.extractSkillsObject === 'function') ? norm.extractSkillsObject(p) : (p.skills || {});
            return SILQ_SKILLS.map(([k, lbl]) => ({ id: k, label: lbl, val: sk[k] !== undefined ? Number(sk[k]) : 0 }));
        })() : [];
        return { realm: r, actions, items, books, arcaneTools, silqSkills };
    }

    function getSubTabItems(frame, subTabOverride) {
        const p = getPlayer(frame);
        const sub = subTabOverride || _state.subTab;
        if (sub === 'quiver') return Array.isArray(p.quiver) ? p.quiver : [];
        if (sub === 'ground' || sub === 'floor') return Array.isArray(p.floor) ? p.floor : (Array.isArray(p.ground) ? p.ground : []);
        return Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : []);
    }

    function sortItemsList(list) {
        if (_state.sortMode === 'name') {
            return list.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
        }
        if (_state.sortMode === 'weight') {
            return list.slice().sort((a, b) => itemWeightLb(b) - itemWeightLb(a));
        }
        return list;
    }

    function filterItemsList(rawList) {
        const q = _state.search.trim().toLowerCase();
        const filtered = rawList.filter((it) => {
            if (!it) return false;
            if (_state.category !== 'all' && resolveItemCategory(it) !== _state.category) return false;
            if (q && !String(it.name || it.desc || '').toLowerCase().includes(q)) return false;
            return true;
        });
        return sortItemsList(filtered);
    }

    function showTooltip(anchorEl, title, sub, cmpText) {
        if (!_tipEl || !anchorEl || !anchorEl.getBoundingClientRect) return;
        clearEl(_tipEl);
        _tipEl.appendChild(el('div', 'sanctum-tip-title', title));
        if (sub) _tipEl.appendChild(el('div', 'sanctum-tip-sub', sub));
        if (cmpText) _tipEl.appendChild(el('div', 'sanctum-tip-cmp', cmpText));
        const r = anchorEl.getBoundingClientRect();
        if (_tipEl.style) {
            _tipEl.style.left = `${Math.min((root.innerWidth || 1280) - 260, Math.max(8, r.right + 8))}px`;
            _tipEl.style.top = `${Math.max(8, r.top)}px`;
        }
        _tipEl.classList.remove('hidden');
    }

    function hideTooltip() {
        if (_tipEl) _tipEl.classList.add('hidden');
    }

    function ensureDom() {
        if (_rootEl && typeof document !== 'undefined' && document.body.contains(_rootEl)) return _rootEl;
        if (typeof document === 'undefined') return null;
        if (typeof root.__ensureSanctumUI === 'function') {
            try { root.__ensureSanctumUI(); } catch (_) {}
        }
        const existing = document.getElementById('yasd-sanctum-root');
        if (existing) existing.remove();

        const overlay = el('section', 'sanctum-root hidden');
        overlay.id = 'yasd-sanctum-root';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Character Sanctum');
        overlay.addEventListener('click', (e) => { if (e.target === overlay) hide(); });

        const shell = el('div', 'sanctum-shell');
        const header = el('header', 'sanctum-header');
        const brand = el('div', 'sanctum-brand');
        const crest = el('div', 'sanctum-crest');
        crest.appendChild(svgEl('crest', 18));
        const titles = el('div');
        const heroNameEl = el('div', 'sanctum-hero-name', 'Wanderer');
        const heroSubEl = el('div', 'sanctum-hero-sub', '');
        titles.append(heroNameEl, heroSubEl);
        brand.append(crest, titles);

        const nav = el('nav', 'sanctum-nav');
        nav.setAttribute('role', 'tablist');
        nav.setAttribute('aria-label', 'Sanctum Sections');
        const tabBtns = new Map();
        for (let i = 0; i < TABS.length; i++) {
            const t = TABS[i];
            const btn = el('button', 'sanctum-tab-btn');
            btn.type = 'button';
            btn.setAttribute('role', 'tab');
            btn.setAttribute('aria-selected', _state.tab === t.id ? 'true' : 'false');
            btn.dataset.tab = t.id;
            btn.appendChild(svgEl(t.icon, 14));
            btn.appendChild(el('span', null, t.label));
            btn.appendChild(el('kbd', null, t.kbd));
            btn.addEventListener('click', () => { _state.tab = t.id; render(); });
            nav.appendChild(btn);
            tabBtns.set(t.id, btn);
        }

        const actions = el('div', 'sanctum-header-actions');
        const goldPill = el('div', 'sanctum-gold-pill', '0 Au');
        const audioBtn = el('button', 'sanctum-btn-crt sanctum-btn-audio');
        audioBtn.id = 'btn-sanctum-audio-config';
        audioBtn.type = 'button';
        audioBtn.setAttribute('aria-label', 'Audio Configuration');
        audioBtn.setAttribute('aria-expanded', 'false');
        audioBtn.title = 'Audio & Music Settings';
        audioBtn.appendChild(svgEl('audio', 14, 'menu-svg'));
        audioBtn.addEventListener('click', (e) => {
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            const wp = root && (root.YasdWebPrimitives || root.YasdPrimitives);
            if (wp && typeof wp.openPopover === 'function') {
                wp.openPopover('quick-volume-popover', audioBtn);
                return;
            }
            const qvp = typeof document !== 'undefined' ? document.getElementById('quick-volume-popover') : null;
            if (!qvp) return;
            if (qvp.classList) qvp.classList.remove('hidden');
            if (typeof qvp.showPopover === 'function') {
                try { qvp.showPopover({ source: audioBtn }); } catch (_) {
                    try { qvp.showPopover(); } catch (_) {}
                }
            }
        });
        const crtBtn = el('button', 'sanctum-btn-crt');
        crtBtn.id = 'sanctum-btn-crt';
        crtBtn.type = 'button';
        crtBtn.appendChild(svgEl('crt', 14));
        crtBtn.appendChild(el('span', null, 'Classic CRT'));
        crtBtn.appendChild(el('kbd', null, 'Tab'));
        crtBtn.addEventListener('click', () => switchToClassicCrt());
        const closeBtn = el('button', 'sanctum-btn-close');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', 'Close Sanctum');
        closeBtn.appendChild(svgEl('close', 14));
        closeBtn.appendChild(el('span', null, 'Esc'));
        closeBtn.addEventListener('click', () => hide());
        actions.append(goldPill, audioBtn, crtBtn, closeBtn);
        header.append(brand, nav, actions);
        shell.appendChild(header);

        const panels = new Map();

        // 1. Gear panel
        const gearPanel = el('div', 'sanctum-body-gear');
        const pdCol = el('div', 'sanctum-paperdoll-col');
        const arena = el('div', 'sanctum-arena');
        const leftCol = el('div', 'sanctum-socket-col');
        const stageWrap = el('div', 'sanctum-stage-wrap');
        const rightCol = el('div', 'sanctum-socket-col');
        const stage = el('div', 'sanctum-paperdoll-stage');
        stage.id = 'sanctum-paperdoll-stage';
        stage.setAttribute('aria-label', 'Live 3D Equipped Hero Viewport');
        _stageEl = stage;
        stageWrap.appendChild(stage);

        const ctrls = el('div', 'sanctum-stage-ctrls');
        const presetFull = el('button', 'sanctum-mini-btn', 'Full');
        presetFull.type = 'button';
        presetFull.setAttribute('aria-label', 'Full Body Camera');
        presetFull.addEventListener('click', () => { _state.camPreset = 'full'; const pd = getPaperdoll(); if (pd && pd.setCameraPreset) pd.setCameraPreset('full'); });
        const presetUpper = el('button', 'sanctum-mini-btn', 'Upper');
        presetUpper.type = 'button';
        presetUpper.setAttribute('aria-label', 'Upper Body Camera');
        presetUpper.addEventListener('click', () => { _state.camPreset = 'upper'; const pd = getPaperdoll(); if (pd && pd.setCameraPreset) pd.setCameraPreset('upper'); });
        const bZoomIn = el('button', 'sanctum-mini-btn', '+');
        bZoomIn.type = 'button';
        bZoomIn.setAttribute('aria-label', 'Zoom In');
        bZoomIn.addEventListener('click', () => { const pd = getPaperdoll(); if (pd) pd.adjustZoom(-0.14); });
        const bReset = el('button', 'sanctum-mini-btn', 'Reset');
        bReset.type = 'button';
        bReset.setAttribute('aria-label', 'Reset Camera');
        bReset.addEventListener('click', () => { _state.camPreset = 'full'; const pd = getPaperdoll(); if (pd) pd.resetCamera(); });
        const bZoomOut = el('button', 'sanctum-mini-btn', '-');
        bZoomOut.type = 'button';
        bZoomOut.setAttribute('aria-label', 'Zoom Out');
        bZoomOut.addEventListener('click', () => { const pd = getPaperdoll(); if (pd) pd.adjustZoom(0.14); });
        ctrls.append(presetFull, presetUpper, bZoomIn, bReset, bZoomOut);
        stageWrap.appendChild(ctrls);

        const socketMap = new Map();
        for (let i = 0; i < SOCKET_DEFS.length; i++) {
            const def = SOCKET_DEFS[i];
            const btn = el('button', 'sanctum-socket');
            btn.type = 'button';
            btn.dataset.slot = def.id;
            btn.appendChild(svgEl(def.icon, 16, 'sock-ico'));
            const meta = el('span', 'sock-meta');
            meta.appendChild(el('span', 'sock-lbl', def.label));
            const valEl = el('span', 'sock-val', 'Empty');
            meta.appendChild(valEl);
            btn.appendChild(meta);
            btn.addEventListener('click', () => {
                if (_state.inspSource === 'slot' && _state.selectedSlotId === def.id) {
                    _state.selectedSlotId = null;
                    _state.inspSource = 'pack';
                    applyPaperdollCameraPreset('full');
                } else {
                    _state.selectedSlotId = def.id;
                    _state.inspSource = 'slot';
                    applyPaperdollCameraPreset(resolveSocketCameraPreset(def.id));
                }
                render();
            });
            btn.addEventListener('focus', () => {
                applyPaperdollCameraPreset(resolveSocketCameraPreset(def.id));
            });
            btn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                const sock = resolveEquipSlots(getPlayer(_state.frame), _state.realm).sockets.find((s) => s.id === def.id);
                if (sock && sock.item) handlePrimaryItemAction(sock.item, 'equip');
            });
            btn.addEventListener('dragover', (e) => { e.preventDefault(); btn.classList.add('drag-over'); });
            btn.addEventListener('dragleave', () => btn.classList.remove('drag-over'));
            btn.addEventListener('drop', (e) => {
                e.preventDefault();
                btn.classList.remove('drag-over');
                if (_state.dragPayload && _state.dragPayload.source === 'pack' && _state.dragPayload.key) {
                    const eqItem = _state.dragPayload.item || null;
                    const cat = eqItem ? resolveItemCategory(eqItem) : 'tools';
                    if (eqItem && (cat === 'consumables' || (cat === 'tools' && def.id !== 'light'))) {
                        _state.dragPayload = null;
                        return;
                    }
                    const eqVerbKey = resolveRealmVerbKey('equip', eqItem, 'w');
                    if (eqItem) handlePrimaryItemAction(eqItem, 'pack');
                    else dispatchIntent({ verb: eqVerbKey === 'W' ? 'wear' : (eqVerbKey === 'P' ? 'puton' : 'wield'), item: _state.dragPayload.key }, [eqVerbKey, _state.dragPayload.key]);
                    _state.dragPayload = null;
                }
            });
            socketMap.set(def.id, { btn, valEl });
            if (def.col === 'left') leftCol.appendChild(btn);
            else rightCol.appendChild(btn);
        }

        arena.append(leftCol, stageWrap, rightCol);
        const extrasBar = el('div', 'sanctum-extra-sockets hidden');
        const statsBar = el('div', 'sanctum-stats-bar');
        pdCol.append(arena, extrasBar, statsBar);

        const packCol = el('div', 'sanctum-pack-col');
        const packHead = el('div', 'sanctum-pack-head');
        const subTabs = el('div', 'sanctum-subtabs');
        const subTabBtns = new Map();
        for (const st of [{ id: 'pack', label: 'Pack' }, { id: 'quiver', label: 'Quiver' }, { id: 'ground', label: 'Floor' }]) {
            const b = el('button', 'sanctum-subtab', st.label);
            b.type = 'button';
            b.addEventListener('click', () => { _state.subTab = st.id; _state.selectedIndex = 0; _state.inspSource = 'pack'; applyPaperdollCameraPreset('full'); render(); });
            subTabs.appendChild(b);
            subTabBtns.set(st.id, b);
        }
        const searchIn = el('input', 'sanctum-search');
        searchIn.id = 'sanctum-search';
        searchIn.type = 'search';
        searchIn.placeholder = 'Filter items...';
        searchIn.setAttribute('aria-label', 'Filter inventory items');
        searchIn.addEventListener('input', (e) => { _state.search = e.target.value || ''; _state.selectedIndex = 0; render(); });
        const sortBtn = el('button', 'sanctum-mini-btn', 'Sort: Slot');
        sortBtn.type = 'button';
        sortBtn.addEventListener('click', () => {
            const order = ['slot', 'name', 'weight'];
            _state.sortMode = order[(order.indexOf(_state.sortMode) + 1) % order.length];
            sortBtn.textContent = `Sort: ${_state.sortMode[0].toUpperCase()}${_state.sortMode.slice(1)}`;
            render();
        });
        packHead.append(subTabs, searchIn, sortBtn);

        const catBar = el('div', 'sanctum-cat-bar');
        const catBtns = new Map();
        for (const c of [{ id: 'all', label: 'All' }, { id: 'weapons', label: 'Weapons' }, { id: 'armor', label: 'Armor' }, { id: 'consumables', label: 'Supplies' }, { id: 'jewelry', label: 'Relics' }]) {
            const cp = el('button', 'sanctum-cat-pill', c.label);
            cp.type = 'button';
            cp.addEventListener('click', () => { _state.category = c.id; _state.selectedIndex = 0; _state.inspSource = 'pack'; applyPaperdollCameraPreset('full'); render(); });
            catBar.appendChild(cp);
            catBtns.set(c.id, cp);
        }
        const encBar = el('div', 'sanctum-enc-bar');
        const listBox = el('div', 'sanctum-item-list');
        listBox.addEventListener('dragover', (e) => { if (_state.subTab === 'pack' && _state.dragPayload && _state.dragPayload.source === 'equip') e.preventDefault(); });
        listBox.addEventListener('drop', (e) => {
            e.preventDefault();
            if (_state.subTab === 'pack' && _state.dragPayload && _state.dragPayload.source === 'equip' && _state.dragPayload.key) {
                const un = resolveUnequipVerb(_state.dragPayload.item, 't');
                dispatchIntent({ verb: un.id, item: _state.dragPayload.key }, [un.key, _state.dragPayload.key]);
                _state.dragPayload = null;
            }
        });
        overlay.addEventListener('dragend', () => { _state.dragPayload = null; });
        packCol.append(packHead, catBar, encBar, listBox);

        const inspCol = el('div', 'sanctum-insp-col');
        inspCol.id = 'sanctum-inspector';
        gearPanel.append(pdCol, packCol, inspCol);
        panels.set('gear', gearPanel);

        // 2..4 Panels
        const statsPanel = el('div', 'sanctum-body-stats hidden');
        panels.set('stats', statsPanel);
        const spellsPanel = el('div', 'sanctum-body-spells hidden');
        panels.set('spells', spellsPanel);
        const floorPanel = el('div', 'sanctum-body-floor hidden');
        panels.set('floor', floorPanel);

        // 5. Commands panel
        const cmdPanel = el('div', 'sanctum-body-commands hidden');
        const cmdBar = el('div', 'sanctum-cmd-bar');
        const cmdTitle = el('div', 'sanctum-hero-sub', 'Engine Actions');
        const cmdSearch = el('input', 'sanctum-search');
        cmdSearch.id = 'sanctum-cmd-search';
        cmdSearch.type = 'search';
        cmdSearch.placeholder = 'Search commands (cast, search, drop...)';
        cmdSearch.setAttribute('aria-label', 'Search engine commands');
        cmdSearch.addEventListener('input', (e) => { _state.cmdSearch = e.target.value || ''; renderCommandsContent(); });
        cmdBar.append(cmdTitle, cmdSearch);
        const cmdGrid = el('div', 'sanctum-cmd-grid');
        cmdPanel.append(cmdBar, cmdGrid);
        panels.set('commands', cmdPanel);

        for (const pEl of panels.values()) shell.appendChild(pEl);
        const tip = el('div', 'sanctum-tooltip hidden');
        tip.id = 'sanctum-tooltip';
        _tipEl = tip;
        overlay.append(shell, tip);
        document.body.appendChild(overlay);
        _rootEl = overlay;

        _refs = {
            heroNameEl, heroSubEl, goldPill, tabBtns, panels,
            socketMap, extrasBar, statsBar, subTabBtns, catBtns, searchIn, encBar, listBox, inspCol,
            statsPanel, spellsPanel, floorPanel, cmdTitle, cmdSearch, cmdGrid
        };
        return _rootEl;
    }

    function getItemViewModelMap(frame, realm, tabArg) {
        const is = getItemSheet();
        const map = new Map();
        if (!is || typeof is.buildItemViewModel !== 'function' || !frame) return map;
        const vms = is.buildItemViewModel(frame, realm, tabArg);
        if (!Array.isArray(vms)) return map;
        for (let i = 0; i < vms.length; i++) {
            const vm = vms[i];
            if (!vm) continue;
            if (vm.raw) map.set(vm.raw, vm);
            if (vm.letter) map.set(`k:${vm.letter}`, vm);
            if (vm.name) map.set(`n:${vm.name}`, vm);
        }
        return map;
    }

    function lookupItemVm(vmMap, item) {
        if (!vmMap || !item) return null;
        return vmMap.get(item) || vmMap.get(`k:${item.key || item.letter || ''}`) || vmMap.get(`n:${item.name || item.desc || ''}`) || null;
    }

    function computeFrameDigest(frame, realm) {
        const p = getPlayer(frame);
        const r = String(realm || (frame && frame.realm) || 'angband').toLowerCase();
        const eq = getPlayerEquip(p).map((x) => (x && `${x.letter || ''}:${x.name || x.desc || ''}`) || '').join('|');
        const invSrc = Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : []);
        const inv = invSrc.map((x) => (x && `${x.letter || ''}:${x.name || x.desc || ''}:${x.count || x.qty || 1}:${x.equipped ? 1 : 0}:${x.vm ?? ''}`) || '').join('|');
        const quiv = (Array.isArray(p.quiver) ? p.quiver : []).map((x) => (x && x.name) || '').join('|');
        const flr = (Array.isArray(p.floor) ? p.floor : (Array.isArray(p.ground) ? p.ground : [])).map((x) => (x && x.name) || '').join('|');
        const spl = (Array.isArray(p.spells) ? p.spells : []).map((x) => (x && x.name) || '').join('|');
        const st = p.stats ? JSON.stringify(p.stats) : '';
        const res = p.resists ? JSON.stringify(p.resists) : '';
        const depth = (frame && frame.depth) ?? p.depth ?? 0;
        return `${r}:d${depth}:${p.hp ?? ''}/${p.hp_max ?? p.maxHp ?? p.mhp ?? ''}:${p.sp ?? ''}:ac${p.ac ?? ''}:au${p.au ?? p.gold ?? 0}:${eq}::${inv}::${quiv}::${flr}::${spl}::${st}::${res}`;
    }

    function handlePrimaryItemAction(item, sourceType) {
        const is = getItemSheet();
        const k = validItemKey(item);
        if (!item) return;
        const tabArg = sourceType === 'equip' ? 'gear' : (sourceType || 'pack');
        const vmMap = getItemViewModelMap(_state.frame, _state.realm, tabArg);
        const vm = lookupItemVm(vmMap, item);
        const verbs = vm && Array.isArray(vm.validVerbs) ? vm.validVerbs : [];
        const primaryVerb = verbs.find((v) => v && v.primary && !v.disabled) || verbs.find((v) => v && !v.disabled);
        const pd = getPaperdoll();
        const srcKind = sourceType === 'equip' ? 'equip' : (sourceType === 'quiver' ? 'quiver' : ((sourceType === 'ground' || sourceType === 'floor') ? 'floor' : 'pack'));
        if (sourceType === 'equip') {
            _state.pendingActionUntil = Date.now() + 2800;
            if (is && typeof is.executeVerb === 'function' && primaryVerb) {
                is.executeVerb(vm || item, primaryVerb, _state.realm, undefined, { source: srcKind });
                if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
                return;
            }
            if (k) {
                const un = resolveUnequipVerb(item, 't');
                dispatchIntent({ verb: un.id, item: k, source: 'equip' }, [un.key, k]);
                if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
            }
            return;
        }
        if (sourceType === 'ground' || sourceType === 'floor') {
            hide();
            const pk = resolveRealmVerbKey('pickup', item, 'g');
            dispatchIntent({ verb: 'pickup', item: k || undefined, source: 'floor' }, k ? [pk, k] : [pk]);
            return;
        }
        const keepOpenVerbs = new Set(['wield', 'wear', 'puton', 'takeoff', 'remove']);
        if (is && typeof is.executeVerb === 'function') {
            const fallbackEqKey = resolveRealmVerbKey('equip', item, 'w');
            const verb = primaryVerb || { id: fallbackEqKey === 'W' ? 'wear' : (fallbackEqKey === 'P' ? 'puton' : 'wield'), key: fallbackEqKey, label: 'Equip / Use' };
            if (!keepOpenVerbs.has(verb.id)) hide();
            else _state.pendingActionUntil = Date.now() + 2800;
            is.executeVerb(vm || item, verb, _state.realm, undefined, { source: srcKind });
            if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
            return;
        }
        if (k) {
            const fallbackEqKey = resolveRealmVerbKey('equip', item, 'w');
            dispatchIntent({ verb: fallbackEqKey === 'W' ? 'wear' : (fallbackEqKey === 'P' ? 'puton' : 'wield'), item: k }, [fallbackEqKey, k]);
            if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
        }
    }

    function renderGearContent() {
        const frame = _state.frame;
        const player = getPlayer(frame);
        const equipList = getPlayerEquip(player);
        const resolved = resolveEquipSlots(player, _state.realm);
        let selectedEquipItem = null;

        for (let i = 0; i < resolved.sockets.length; i++) {
            const s = resolved.sockets[i];
            const ref = _refs.socketMap.get(s.id);
            if (!ref) continue;
            const { btn, valEl } = ref;
            btn.className = 'sanctum-socket';
            if (!s.item) btn.classList.add('empty');
            else {
                const rc = detectRarityClass(s.item);
                if (rc) btn.classList.add(rc);
            }
            if (_state.selectedSlotId === s.id) {
                btn.classList.add('selected');
                selectedEquipItem = s.item;
            }
            valEl.textContent = s.item ? (s.item.name || s.item.desc || 'Equipped') : 'Empty';
            btn.draggable = Boolean(s.item);
            btn.ondragstart = s.item ? () => { _state.dragPayload = { source: 'equip', key: validItemKey(s.item), item: s.item }; } : null;
        }

        clearEl(_refs.extrasBar);
        if (resolved.extras.length > 0) {
            _refs.extrasBar.classList.remove('hidden');
            for (let i = 0; i < resolved.extras.length; i++) {
                const ex = resolved.extras[i];
                const ek = validItemKey(ex);
                const pill = el('button', 'sanctum-cat-pill', `${ek ? `[${ek}] ` : ''}${ex.name || ex.desc || 'Gear'}`);
                pill.type = 'button';
                pill.addEventListener('click', () => handlePrimaryItemAction(ex, 'equip'));
                _refs.extrasBar.appendChild(pill);
            }
        } else {
            _refs.extrasBar.classList.add('hidden');
        }

        const statsVm = buildHeroStatsVm(frame, _state.realm);
        clearEl(_refs.statsBar);
        for (let i = 0; i < statsVm.cells.length; i++) {
            const cell = el('div', 'sanctum-stat-cell');
            cell.appendChild(el('span', 'st-k', statsVm.cells[i].k));
            cell.appendChild(el('span', 'st-v', statsVm.cells[i].v));
            _refs.statsBar.appendChild(cell);
        }

        for (const [id, b] of _refs.subTabBtns.entries()) {
            if (_state.subTab === id) b.classList.add('active'); else b.classList.remove('active');
        }
        for (const [id, b] of _refs.catBtns.entries()) {
            if (_state.category === id) b.classList.add('active'); else b.classList.remove('active');
        }
        if (_refs.searchIn.value !== _state.search) _refs.searchIn.value = _state.search;

        const rawContainerItems = getSubTabItems(frame);
        const totalWt = rawContainerItems.reduce((acc, it) => acc + itemWeightLb(it), 0);
        const capLb = Number(player.maxWeightLb || player.carryCapLb || 0);
        _refs.encBar.textContent = capLb > 0
            ? `Weight: ${totalWt.toFixed(1)} / ${capLb.toFixed(1)} lb (${rawContainerItems.length} items)`
            : `Pack Weight: ${totalWt.toFixed(1)} lb (${rawContainerItems.length} items)`;

        const filtered = filterItemsList(rawContainerItems);
        if (_state.selectedIndex >= filtered.length) _state.selectedIndex = Math.max(0, filtered.length - 1);

        clearEl(_refs.listBox);
        const is = getItemSheet();
        if (filtered.length === 0) {
            _refs.listBox.appendChild(el('div', 'sanctum-empty', 'No matching items in this container.'));
        } else {
            for (let i = 0; i < filtered.length; i++) {
                const it = filtered[i];
                const ik = validItemKey(it);
                const row = el('button', `sanctum-item-row${_state.inspSource === 'pack' && i === _state.selectedIndex ? ' selected' : ''}`);
                row.type = 'button';
                row.draggable = _state.subTab === 'pack' && Boolean(ik);
                const rc = detectRarityClass(it);
                if (rc) row.classList.add(rc);
                if (ik) row.appendChild(el('kbd', 'sanctum-kbd', ik));
                row.appendChild(el('span', 'sanctum-item-name', String(it.name || it.desc || 'Unknown item')));
                const wt = itemWeightLb(it);
                if (wt > 0) row.appendChild(el('span', 'sanctum-item-wt', `${wt.toFixed(1)}lb`));
                const isWorn = Boolean(it.equipped || equipList.includes(it) || /\((?:worn|being worn|weapon in hand|in hand|wielded)\b/i.test(String(it.name || '')));
                const rawCmp = (!isWorn && is && typeof is.compareWithEquipped === 'function') ? is.compareWithEquipped(it, equipList, _state.realm) : null;
                const cmp = formatComparison(rawCmp, equipList, it);
                if (isWorn) {
                    row.appendChild(el('span', 'sanctum-cmp', 'Equipped'));
                } else if (cmp && cmp.summary) {
                    const badge = el('span', 'sanctum-cmp', cmp.summary);
                    if (cmp.isBetter === true) badge.classList.add('up');
                    else if (cmp.isBetter === false) badge.classList.add('dn');
                    row.appendChild(badge);
                }
                row.addEventListener('click', (e) => {
                    if (e && e.ctrlKey && ik && _state.subTab === 'pack') {
                        dispatchIntent({ verb: 'drop', item: ik }, ['d', ik]);
                        return;
                    }
                    _state.selectedIndex = i;
                    _state.inspSource = 'pack';
                    applyPaperdollCameraPreset('full');
                    render();
                });
                row.addEventListener('dblclick', () => handlePrimaryItemAction(it, _state.subTab));
                row.addEventListener('contextmenu', (e) => { e.preventDefault(); handlePrimaryItemAction(it, _state.subTab); });
                row.addEventListener('mouseenter', () => showTooltip(row, String(it.name || 'Item'), wt > 0 ? `${wt.toFixed(1)} lb` : '', cmp ? cmp.detail : ''));
                row.addEventListener('mouseleave', hideTooltip);
                row.ondragstart = () => { _state.dragPayload = { source: 'pack', key: ik, item: it }; };
                _refs.listBox.appendChild(row);
            }
        }

        clearEl(_refs.inspCol);
        const packSelected = filtered[_state.selectedIndex] || null;
        const inspTarget = _state.inspSource === 'slot' ? (selectedEquipItem || packSelected) : (packSelected || selectedEquipItem);
        const inspTabArg = (_state.inspSource === 'slot' && selectedEquipItem) ? 'gear' : (packSelected ? _state.subTab : 'gear');
        if (!inspTarget) {
            _refs.inspCol.appendChild(el('div', 'sanctum-empty', 'Select an equipment socket or pack item to inspect actions and compare stats.'));
        } else {
            const vmMap = getItemViewModelMap(frame, _state.realm, inspTabArg);
            const vm = lookupItemVm(vmMap, inspTarget);
            const inspBox = el('div', 'sanctum-insp-box');
            const titleEl = el('h3', 'sanctum-insp-title', String((vm && vm.name) || inspTarget.name || inspTarget.desc || 'Item'));
            const rc = detectRarityClass(inspTarget);
            if (rc) titleEl.classList.add(rc);
            inspBox.appendChild(titleEl);

            const ik = validItemKey(inspTarget) || (vm && vm.letter) || '';
            const wt = itemWeightLb(inspTarget);
            const metaLine = [
                ik ? `Slot [${ik}]` : '',
                wt > 0 ? `${wt.toFixed(1)} lb` : '',
                resolveItemCategory(inspTarget).toUpperCase(),
                (vm && vm.bucInfo && vm.bucInfo.label) ? vm.bucInfo.label : ''
            ].filter(Boolean).join(' - ');
            inspBox.appendChild(el('div', 'sanctum-hero-sub', metaLine));

            const isTargetWorn = inspTabArg === 'gear' || Boolean(inspTarget.equipped || equipList.includes(inspTarget) || /\((?:worn|being worn|weapon in hand|in hand|wielded)\b/i.test(String(inspTarget.name || '')));
            const rawCmp = (!isTargetWorn && ((vm && vm.compare) || (is && typeof is.compareWithEquipped === 'function' ? is.compareWithEquipped(inspTarget, equipList, _state.realm) : null)));
            const cmp = !isTargetWorn ? formatComparison(rawCmp, equipList, inspTarget) : null;
            if (cmp && cmp.detail) {
                const cmpCard = el('div', `sanctum-compare-card${cmp.isBetter === true ? ' up' : (cmp.isBetter === false ? ' dn' : '')}`);
                cmpCard.appendChild(el('div', 'cmp-lbl', 'Equipped Compare'));
                cmpCard.appendChild(el('div', 'cmp-val', cmp.detail));
                inspBox.appendChild(cmpCard);
            }

            const verbGrid = el('div', 'sanctum-verb-grid');
            const verbs = (vm && Array.isArray(vm.validVerbs) && vm.validVerbs.length > 0)
                ? vm.validVerbs
                : (inspTabArg === 'gear'
                    ? [{ id: 'takeoff', key: 't', label: 'Remove', primary: true }, { id: 'examine', key: 'I', label: 'Examine' }]
                    : (inspTabArg === 'ground' || inspTabArg === 'floor')
                        ? [{ id: 'pickup', key: resolveRealmVerbKey('pickup', inspTarget, 'g'), label: 'Pick Up', primary: true }, { id: 'examine', key: resolveRealmVerbKey('examine', inspTarget, 'I'), label: 'Examine' }]
                        : [{ id: 'wield', key: 'w', label: 'Equip / Use', primary: true }, { id: 'examine', key: 'I', label: 'Examine' }, { id: 'drop', key: 'd', label: 'Drop' }]);
            for (let i = 0; i < verbs.length; i++) {
                const v = verbs[i];
                const vb = el('button', `sanctum-verb-btn${v.primary ? ' primary' : ''}${v.disabled ? ' disabled' : ''}`, v.label || v.id);
                vb.type = 'button';
                vb.disabled = Boolean(v.disabled);
                if (v.disabled) vb.setAttribute('aria-disabled', 'true');
                vb.addEventListener('click', () => {
                    const keepOpen = v && (v.id === 'wield' || v.id === 'wear' || v.id === 'puton' || v.id === 'takeoff' || v.id === 'remove' || v.id === 'uninscribe');
                    if (!keepOpen) hide();
                    else _state.pendingActionUntil = Date.now() + 2800;
                    const inspSourceKind = inspTabArg === 'gear' ? 'equip' : (inspTabArg === 'quiver' ? 'quiver' : ((inspTabArg === 'ground' || inspTabArg === 'floor') ? 'floor' : 'pack'));
                    if (is && typeof is.executeVerb === 'function') is.executeVerb(vm || inspTarget, v, _state.realm, undefined, { source: inspSourceKind });
                    else handlePrimaryItemAction(inspTarget, inspTabArg === 'gear' ? 'equip' : inspTabArg);
                    const pd = getPaperdoll();
                    if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
                });
                verbGrid.appendChild(vb);
            }
            inspBox.appendChild(verbGrid);

            const qsRow = el('div', 'sanctum-qs-row');
            qsRow.appendChild(el('span', 'sanctum-qs-lbl', 'Bind Quickbar:'));
            const slotsMap = (is && typeof is.getQuickSlots === 'function') ? is.getQuickSlots() : [];
            const primaryVerb = verbs.find((v) => v && v.primary && !v.disabled) || verbs[0] || { id: 'use', key: 'q' };
            for (let qIdx = 1; qIdx <= 4; qIdx++) {
                const bound = slotsMap[qIdx - 1];
                const isBound = bound && bound.item && (bound.item.name === inspTarget.name || (ik && bound.item.letter === ik));
                const qb = el('button', `sanctum-subtab${isBound ? ' active' : ''}`, String(qIdx));
                qb.type = 'button';
                qb.addEventListener('click', () => {
                    if (root && root.QuickActions && typeof root.QuickActions.setSlot === 'function') {
                        const vKey = (primaryVerb && primaryVerb.key) || 'q';
                        root.QuickActions.setSlot(_state.realm, qIdx - 1, {
                            type: 'item',
                            verb: vKey,
                            name: inspTarget.name,
                            normalizedName: String(inspTarget.name || '').toLowerCase(),
                            tval: Number(inspTarget.tval) || 0,
                            fallbackKey: ik || 'a'
                        });
                        if (typeof root.QuickActions.renderBar === 'function') {
                            root.QuickActions.renderBar(_state.frame, _state.realm);
                        }
                    }
                    if (is && typeof is.bindQuickSlot === 'function') {
                        is.bindQuickSlot(qIdx, vm || { name: inspTarget.name, letter: ik, tval: inspTarget.tval, raw: inspTarget }, primaryVerb);
                    }
                    render();
                });
                qsRow.appendChild(qb);
            }
            inspBox.appendChild(qsRow);
            _refs.inspCol.appendChild(inspBox);
        }

        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') {
            pd.setActive(true, _stageEl);
            pd.sync(player, _state.realm, getApp().dungeon);
        }
    }

    function renderStatsContent() {
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);
        const panel = _refs.statsPanel;
        clearEl(panel);
        const p = getPlayer(_state.frame);
        const r = String(_state.realm || 'angband').toLowerCase();
        const norm = getNormalizer();
        const statsVm = buildHeroStatsVm(_state.frame, r);

        const topGrid = el('div', 'sanctum-stats-grid');
        const coreBox = el('div', 'sanctum-card');
        coreBox.appendChild(el('h3', 'sanctum-card-title', 'Attributes & Vitals'));
        const attrList = el('div', 'sanctum-kv-grid');
        for (let i = 0; i < statsVm.cells.length; i++) {
            const c = el('div', 'sanctum-stat-cell');
            c.appendChild(el('span', 'st-k', statsVm.cells[i].k));
            c.appendChild(el('span', 'st-v', statsVm.cells[i].v));
            attrList.appendChild(c);
        }
        coreBox.appendChild(attrList);
        topGrid.appendChild(coreBox);

        const resBox = el('div', 'sanctum-card');
        resBox.appendChild(el('h3', 'sanctum-card-title', (r === 'silq' || r === 'brogue' || r === 'rogue') ? 'Elemental Resistances' : 'Elemental & Planar Resistances'));
        const resGrid = el('div', 'sanctum-res-grid');
        const resObj = (p.resists && typeof p.resists === 'object') ? p.resists : {};
        const realmResDefs = r === 'silq'
            ? RESIST_DEFS.filter(([k]) => k === 'fire' || k === 'cold' || k === 'pois' || k === 'dark')
            : (r === 'brogue' || r === 'rogue')
                ? RESIST_DEFS.filter(([k]) => k === 'fire' || k === 'cold' || k === 'pois' || k === 'elec')
                : (r === 'dcss')
                    ? RESIST_DEFS.filter(([k]) => k === 'acid' || k === 'elec' || k === 'fire' || k === 'cold' || k === 'pois' || k === 'neth')
                    : RESIST_DEFS;
        for (let i = 0; i < realmResDefs.length; i++) {
            const [rk, rLbl] = realmResDefs[i];
            const val = resObj[rk] ?? p[`res_${rk}`] ?? p[rk];
            const active = Boolean(val && val !== 0 && val !== '0');
            resGrid.appendChild(el('div', `sanctum-res-pill${active ? ' active' : ''}`, `${rLbl}: ${active ? (typeof val === 'number' && val > 1 ? `${val}x` : 'RES') : '-'}`));
        }
        resBox.appendChild(resGrid);
        topGrid.appendChild(resBox);
        panel.appendChild(topGrid);

        const botGrid = el('div', 'sanctum-stats-grid');
        const flagBox = el('div', 'sanctum-card');
        flagBox.appendChild(el('h3', 'sanctum-card-title', 'Sustains, Immunities & Status Flags'));
        const flagGrid = el('div', 'sanctum-res-grid');
        const flagsObj = (p.flags && typeof p.flags === 'object') ? p.flags : {};
        for (let i = 0; i < FLAG_DEFS.length; i++) {
            const [fk, fLbl] = FLAG_DEFS[i];
            const on = fk === 'telepathy'
                ? Boolean(flagsObj.telepathy || flagsObj.esp || p.telepathy || p.esp)
                : Boolean(flagsObj[fk] || p[fk]);
            flagGrid.appendChild(el('div', `sanctum-res-pill${on ? ' active' : ''}`, `${fLbl}: ${on ? 'ON' : '-'}`));
        }
        flagBox.appendChild(flagGrid);
        botGrid.appendChild(flagBox);

        const skBox = el('div', 'sanctum-card');
        skBox.appendChild(el('h3', 'sanctum-card-title', r === 'silq' ? 'Sil-Q Combat & Craft Skills' : 'Realm Combat & Speed'));
        const skGrid = el('div', 'sanctum-kv-grid');
        const skObj = norm ? norm.extractSkillsObject(p) : {};
        if (r === 'silq' || Object.keys(skObj).length > 0) {
            for (let i = 0; i < SILQ_SKILLS.length; i++) {
                const [sk, sLbl] = SILQ_SKILLS[i];
                const cell = el('div', 'sanctum-stat-cell');
                cell.appendChild(el('span', 'st-k', sLbl));
                cell.appendChild(el('span', 'st-v', String(skObj[sk] ?? p[sLbl.toLowerCase()] ?? 0)));
                skGrid.appendChild(cell);
            }
        } else {
            for (const [k, v] of [['Speed', p.speed ?? 0], ['To-Hit', p.to_h ?? p.toHit ?? 0], ['To-Dam', p.to_d ?? p.toDam ?? 0], ['EXP', p.exp ?? 0]]) {
                const cell = el('div', 'sanctum-stat-cell');
                cell.appendChild(el('span', 'st-k', k));
                cell.appendChild(el('span', 'st-v', String(v)));
                skGrid.appendChild(cell);
            }
        }
        skBox.appendChild(skGrid);
        botGrid.appendChild(skBox);
        panel.appendChild(botGrid);
    }

    function renderSpellsContent() {
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);
        const panel = _refs.spellsPanel;
        clearEl(panel);

        const p = getPlayer(_state.frame);
        const vm = buildSpellsVm(_state.frame, _state.realm);
        const actions = el('div', 'sanctum-magic-actions');
        const pillRow = el('div', 'sanctum-subtabs');
        for (let i = 0; i < vm.actions.length; i++) {
            const act = vm.actions[i];
            const b = el('button', 'sanctum-magic-pill');
            b.type = 'button';
            b.appendChild(svgEl('spell', 14));
            b.appendChild(el('span', null, act.label));
            b.appendChild(el('kbd', 'sanctum-kbd', act.key === 'tab' ? 'Tab' : act.key));
            b.addEventListener('click', () => {
                if (act.id === 'abilities' && _state.realm === 'silq') {
                    switchToClassicCrt();
                    sendKey('tab');
                    return;
                }
                hide();
                dispatchIntent({ verb: act.id }, [act.key]);
            });
            pillRow.appendChild(b);
        }
        actions.appendChild(pillRow);
        const spCur = Number(p.sp ?? p.csp ?? 0);
        const spMax = Number(p.sp_max ?? p.max_sp ?? p.msp ?? 0);
        const studyCnt = Number(p.study || 0);
        const deityName = String(p.god || p.deity || '').trim();
        const pietyStars = Number(p.piety_stars || p.piety || 0);
        const metaParts = [`${vm.realm.toUpperCase()} Grimoire & Skills`];
        if (spMax > 0) metaParts.push(`${_state.realm === 'silq' ? 'Voice' : 'MP'} ${spCur}/${spMax}`);
        if (studyCnt > 0) metaParts.push(`Study Ready (${studyCnt})`);
        if (deityName && deityName !== 'No God') metaParts.push(`Deity: ${deityName}${pietyStars > 0 ? ` (${pietyStars}★)` : ''}`);
        actions.appendChild(el('div', 'sanctum-hero-sub', metaParts.join('  |  ')));
        panel.appendChild(actions);

        const grid = el('div', 'sanctum-spell-grid');
        if (vm.books && vm.books.length > 0) {
            const rk = getRealmKeys();
            const browseK = (rk && typeof rk.realmKey === 'function' && rk.realmKey('browse', _state.realm)) || 'b';
            const studyK = (rk && typeof rk.realmKey === 'function' && rk.realmKey('study', _state.realm)) || 'G';
            const castK = (rk && typeof rk.realmKey === 'function' && rk.realmKey('cast', _state.realm)) || 'm';
            for (let i = 0; i < vm.books.length; i++) {
                const bk = vm.books[i];
                const card = el('div', 'sanctum-spell-card');
                card.appendChild(el('kbd', 'sanctum-kbd', bk.key));
                const body = el('div', 'sp-body');
                body.appendChild(el('div', 'sp-name', bk.name));
                body.appendChild(el('div', 'sp-meta', studyCnt > 0 ? `Tome [${bk.key}] - ${studyCnt} verse(s) available to study` : `Carried Spellbook [${bk.key}]`));
                const rowBtns = el('div', 'sanctum-subtabs');
                const mkTomeBtn = (lbl, verb, keySpec, primary) => {
                    const tb = el('button', `sanctum-verb-btn${primary ? ' primary' : ''}`, lbl);
                    tb.type = 'button';
                    tb.addEventListener('click', () => {
                        hide();
                        dispatchIntent({ verb, book: bk.key, item: bk.key }, [keySpec, bk.key]);
                    });
                    return tb;
                };
                rowBtns.appendChild(mkTomeBtn(`Browse [${browseK}]`, 'browse', browseK, false));
                if (studyCnt > 0) rowBtns.appendChild(mkTomeBtn(`Study [${studyK}]`, 'study', studyK, true));
                rowBtns.appendChild(mkTomeBtn(`Cast [${castK}]`, 'cast', castK, studyCnt === 0));
                body.appendChild(rowBtns);
                card.appendChild(body);
                grid.appendChild(card);
            }
        }
        if (vm.silqSkills && vm.silqSkills.length > 0) {
            for (let i = 0; i < vm.silqSkills.length; i++) {
                const sk = vm.silqSkills[i];
                const card = el('button', 'sanctum-spell-card');
                card.type = 'button';
                card.appendChild(el('kbd', 'sanctum-kbd', String(sk.val)));
                const body = el('div', 'sp-body');
                body.appendChild(el('div', 'sp-name', sk.label));
                body.appendChild(el('div', 'sp-meta', `Rank ${sk.val} - Click to open Abilities Tree [Tab]`));
                card.addEventListener('click', () => {
                    switchToClassicCrt();
                    sendKey('tab');
                });
                card.appendChild(body);
                grid.appendChild(card);
            }
        }
        if (vm.arcaneTools && vm.arcaneTools.length > 0) {
            for (let i = 0; i < vm.arcaneTools.length; i++) {
                const tl = vm.arcaneTools[i];
                const card = el('button', 'sanctum-spell-card');
                card.type = 'button';
                card.appendChild(el('kbd', 'sanctum-kbd', tl.key));
                const body = el('div', 'sp-body');
                body.appendChild(el('div', 'sp-name', tl.name));
                body.appendChild(el('div', 'sp-meta', `Action: ${tl.verb.toUpperCase()} [${tl.verbKey}]`));
                card.addEventListener('click', () => {
                    hide();
                    dispatchIntent({ verb: tl.verb, item: tl.key }, [tl.verbKey, tl.key]);
                });
                card.appendChild(body);
                grid.appendChild(card);
            }
        }
        for (let i = 0; i < vm.items.length; i++) {
            const sp = vm.items[i];
            const card = el('button', 'sanctum-spell-card');
            card.type = 'button';
            card.appendChild(el('kbd', 'sanctum-kbd', sp.key || '?'));
            const body = el('div', 'sp-body');
            body.appendChild(el('div', 'sp-name', sp.name));
            const meta = [
                sp.level !== '' ? `Lv ${sp.level}` : '',
                sp.cost !== '' ? `MP ${sp.cost}` : '',
                sp.fail !== '' ? `Fail ${sp.fail}%` : '',
                sp.info
            ].filter(Boolean).join(' - ');
            body.appendChild(el('div', 'sp-meta', meta || 'Ready'));
            card.appendChild(body);
            card.addEventListener('click', () => {
                hide();
                const bkFreeRealm = _state.realm === 'nethack' || _state.realm === 'dcss' || _state.realm === 'ryod';
                if (_state.realm === 'silq') dispatchIntent({ verb: 'song', song: sp.key }, [resolveRealmVerbKey('song', null, 's'), sp.key]);
                else if (sp.bookKey) dispatchIntent({ verb: 'cast', book: sp.bookKey, spell: sp.key }, [resolveRealmVerbKey('cast', null, 'm'), sp.bookKey, sp.key]);
                else if (bkFreeRealm) dispatchIntent({ verb: 'cast', spell: sp.key }, [resolveRealmVerbKey('cast', null, 'Z'), sp.key]);
                else dispatchIntent({ verb: 'cast' }, [resolveRealmVerbKey('cast', null, 'm')]);
            });
            grid.appendChild(card);
        }
        if (!grid.firstChild) {
            grid.appendChild(el('div', 'sanctum-empty', 'No spellbooks, powers, or arcane tools carried yet. Use the actions above to cast, study, or inspect skills.'));
        }
        panel.appendChild(grid);
    }

    function renderFloorContent() {
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);
        const panel = _refs.floorPanel;
        clearEl(panel);
        const cols = el('div', 'sanctum-stats-grid');

        const qCard = el('div', 'sanctum-card');
        const quiver = getSubTabItems(_state.frame, 'quiver');
        qCard.appendChild(el('h3', 'sanctum-card-title', `Quiver & Ammunition (${quiver.length})`));
        const qList = el('div', 'sanctum-item-list');
        if (quiver.length === 0) qList.appendChild(el('div', 'sanctum-empty', 'Quiver is empty.'));
        else {
            for (let i = 0; i < quiver.length; i++) {
                const it = quiver[i];
                const ik = validItemKey(it);
                const row = el('button', 'sanctum-item-row');
                row.type = 'button';
                if (ik) row.appendChild(el('kbd', 'sanctum-kbd', ik));
                row.appendChild(el('span', 'sanctum-item-name', String(it.name || 'Ammo')));
                row.appendChild(el('span', 'sanctum-cmp', 'Fire [f]'));
                row.addEventListener('click', () => { hide(); dispatchIntent({ verb: 'fire', item: ik || undefined }, ['f']); });
                qList.appendChild(row);
            }
        }
        qCard.appendChild(qList);

        const fCard = el('div', 'sanctum-card');
        const floorItems = getSubTabItems(_state.frame, 'ground');
        fCard.appendChild(el('h3', 'sanctum-card-title', `Floor Tile Items (${floorItems.length})`));
        const fList = el('div', 'sanctum-item-list');
        if (floorItems.length === 0) fList.appendChild(el('div', 'sanctum-empty', 'Nothing lying at your feet.'));
        else {
            const pk = resolveRealmVerbKey('pickup', null, 'g');
            for (let i = 0; i < floorItems.length; i++) {
                const it = floorItems[i];
                const fk = validItemKey(it);
                const row = el('button', 'sanctum-item-row');
                row.type = 'button';
                row.appendChild(el('kbd', 'sanctum-kbd', fk || pk));
                row.appendChild(el('span', 'sanctum-item-name', String(it.name || 'Floor Item')));
                row.appendChild(el('span', 'sanctum-cmp up', 'Pick Up'));
                row.addEventListener('click', () => {
                    hide();
                    dispatchIntent({ verb: 'pickup', item: fk || undefined }, fk ? [pk, fk] : [pk]);
                });
                fList.appendChild(row);
            }
        }
        fCard.appendChild(fList);
        cols.append(qCard, fCard);
        panel.appendChild(cols);
    }

    function renderCommandsContent() {
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);
        _refs.cmdTitle.textContent = `All ${String(_state.realm || 'angband').toUpperCase()} Engine Actions`;
        if (_refs.cmdSearch.value !== _state.cmdSearch) _refs.cmdSearch.value = _state.cmdSearch;

        const cp = getCommandPalette();
        const rawCmds = (cp && typeof cp.listForRealm === 'function')
            ? cp.listForRealm(_state.realm)
            : (cp && typeof cp.getCommandsForRealm === 'function' ? cp.getCommandsForRealm(_state.realm) : []);
        const filtered = (cp && typeof cp.filterCommands === 'function')
            ? cp.filterCommands(rawCmds, 'all', _state.cmdSearch)
            : rawCmds;

        clearEl(_refs.cmdGrid);
        if (!filtered || filtered.length === 0) {
            _refs.cmdGrid.appendChild(el('div', 'sanctum-empty', 'No matching realm commands found.'));
        } else {
            for (let i = 0; i < filtered.length; i++) {
                const c = filtered[i];
                const card = el('button', 'sanctum-cmd-card');
                card.type = 'button';
                card.appendChild(el('kbd', 'sanctum-kbd', String(c.keyDisplay || c.keyLabel || c.key || c.keys || '?')));
                const txt = el('div', 'cmd-txt');
                txt.appendChild(el('div', 'cmd-name', String(c.label || c.name || c.id || 'Action')));
                txt.appendChild(el('div', 'cmd-desc', String(c.desc || c.category || 'Execute realm command')));
                card.appendChild(txt);
                card.addEventListener('click', () => {
                    hide();
                    if (cp && typeof cp.execute === 'function') cp.execute(c, _state.realm);
                    else if (c.key) dispatchIntent({ verb: c.id || 'action', key: c.key }, [c.key]);
                });
                _refs.cmdGrid.appendChild(card);
            }
        }
    }

    function render() {
        if (!_state.open) return;
        const overlay = ensureDom();
        if (!overlay || !_refs) return;

        const statsVm = buildHeroStatsVm(_state.frame, _state.realm);
        _refs.heroNameEl.textContent = statsVm.title;
        _refs.heroSubEl.textContent = statsVm.subtitle;
        _refs.goldPill.textContent = `${statsVm.gold} Au`;

        for (const [id, btn] of _refs.tabBtns.entries()) {
            const active = _state.tab === id;
            if (active) btn.classList.add('active'); else btn.classList.remove('active');
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        }
        for (const [id, panel] of _refs.panels.entries()) {
            if (_state.tab === id) panel.classList.remove('hidden'); else panel.classList.add('hidden');
        }

        if (_state.tab === 'stats') renderStatsContent();
        else if (_state.tab === 'spells') renderSpellsContent();
        else if (_state.tab === 'floor') renderFloorContent();
        else if (_state.tab === 'commands') renderCommandsContent();
        else renderGearContent();
    }

    function show(frame, realm, invokerEl, initialTab, initialSubTab) {
        const app = getApp();
        const targetFrame = frame || app.lastFrame || _state.frame;
        const targetRealm = String(realm || (targetFrame && targetFrame.realm) || app.realm || 'angband').toLowerCase();
        const targetPlayer = (targetFrame && targetFrame.player) || {};
        const isCEngine = targetRealm === 'angband' || targetRealm === 'silq' || targetRealm === 'frogcomposband' || targetRealm === 'hengband';
        const isDeadPlayer = Boolean(targetPlayer.dead || (Number(targetPlayer.hp_max ?? targetPlayer.maxHp ?? targetPlayer.mhp ?? 0) > 0 && (isCEngine ? Number(targetPlayer.hp) < 0 : Number(targetPlayer.hp) <= 0)));
        if ((app && typeof app.isForceTerminal === 'function' && app.isForceTerminal()) || (targetFrame && targetFrame.phase && targetFrame.phase !== 'play') || isDeadPlayer) {
            return false;
        }
        _state.open = true;
        _state.frame = targetFrame;
        _state.realm = targetRealm;
        _state.invokerEl = invokerEl || null;
        _state.lastDigest = computeFrameDigest(_state.frame, _state.realm);
        if (initialTab && TABS.some((t) => t.id === initialTab)) _state.tab = initialTab;
        if (initialSubTab === 'pack' || initialSubTab === 'quiver' || initialSubTab === 'ground') _state.subTab = initialSubTab;
        else if (initialSubTab === 'gear') _state.inspSource = 'slot';
        const overlay = ensureDom();
        if (overlay) {
            if (typeof document !== 'undefined' && document.body && document.body.classList) {
                document.body.classList.add('sanctum-active');
            }
            overlay.classList.remove('hidden');
            render();
        }
        return true;
    }

    function hide() {
        _state.open = false;
        hideTooltip();
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
            document.body.classList.remove('sanctum-active');
        }
        if (_rootEl) _rootEl.classList.add('hidden');
        if (_state.invokerEl && typeof _state.invokerEl.focus === 'function') {
            try { _state.invokerEl.focus(); } catch (_) {}
        }
        _state.invokerEl = null;
    }

    function switchToClassicCrt() {
        hide();
        const app = getApp();
        if (typeof app.setForceTerminal === 'function') app.setForceTerminal(true);
        else if (typeof app.toggleTerminalView === 'function') app.toggleTerminalView();
        else sendKey('i');
    }

    function refresh(frame, realm) {
        if (!_state.open) return false;
        const app = getApp();
        const nextRealm = String(realm || (frame && frame.realm) || _state.realm).toLowerCase();
        const p = getPlayer(frame);
        const isCEng = nextRealm === 'angband' || nextRealm === 'silq' || nextRealm === 'frogcomposband' || nextRealm === 'hengband';
        const hpMax = p ? Number(p.hp_max ?? p.maxHp ?? p.max_hp ?? p.mhp) : 0;
        const isDead = Boolean(p && (p.dead || (p.hp !== undefined && (isCEng ? p.hp < 0 : p.hp <= 0) && hpMax > 0)));
        if (isDead || (frame && frame.phase && frame.phase !== 'play')) {
            hide();
            return false;
        }
        if (frame && frame.ui && (!frame.ui.awaiting_command || (frame.ui.overlay || 0) > 0 || frame.ui.more)) {
            const dispBusy = Boolean(app && app.dispatcher && app.dispatcher.state && app.dispatcher.state !== 'Idle');
            const storeOn = Boolean(root && root.MerchantOverlay3D && typeof root.MerchantOverlay3D.isStoreFrame === 'function' && root.MerchantOverlay3D.isStoreFrame(frame));
            const sm = frame._screenModel;
            const pKind = sm && sm.prompt && sm.prompt.kind;
            const hasBlockingPrompt = Boolean(frame.ui.more || (!dispBusy && (pKind === 'yesno' || pKind === 'direction' || pKind === 'string' || pKind === 'quantity' || pKind === 'count' || pKind === 'item' || pKind === 'menu')));
            if (!storeOn && !hasBlockingPrompt && (dispBusy || Date.now() < _state.pendingActionUntil)) {
                return false;
            }
            _state.pendingActionUntil = 0;
            hide();
            return false;
        }
        _state.pendingActionUntil = 0;
        const nextDigest = computeFrameDigest(frame || _state.frame, nextRealm);
        if (frame) _state.frame = frame;
        if (realm) _state.realm = nextRealm;
        if (nextDigest === _state.lastDigest) return false;
        _state.lastDigest = nextDigest;
        render();
        return true;
    }

    function handleKeyDown(e) {
        if (!_state.open || !e) return false;
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        const inInput = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');

        if (e.key === 'Escape') {
            e.preventDefault();
            const qvp = typeof document !== 'undefined' ? document.getElementById('quick-volume-popover') : null;
            let qvpPopoverOpen = false;
            if (qvp && typeof qvp.matches === 'function') {
                try { qvpPopoverOpen = Boolean(qvp.matches(':popover-open')); } catch (_) { qvpPopoverOpen = false; }
            }
            const qvpOpen = Boolean(qvp && (qvpPopoverOpen || !qvp.classList.contains('hidden')));
            if (qvpOpen) {
                if (root && root.__app && typeof root.__app.hideQuickVolumePopover === 'function') {
                    root.__app.hideQuickVolumePopover();
                } else {
                    try { if (typeof qvp.hidePopover === 'function') qvp.hidePopover(); } catch (_) {}
                    qvp.classList.add('hidden');
                }
                return true;
            }
            if (inInput && typeof active.blur === 'function') {
                active.blur();
            } else {
                hide();
            }
            return true;
        }
        if (e.key === 'Tab' || (e.altKey && (e.key === 't' || e.key === 'T'))) {
            e.preventDefault();
            switchToClassicCrt();
            return true;
        }
        if (inInput) return true;

        const tabIdx = ['1', '2', '3', '4', '5'].indexOf(e.key);
        if (tabIdx >= 0 && TABS[tabIdx]) {
            _state.tab = TABS[tabIdx].id;
            render();
            e.preventDefault();
            return true;
        }
        if (_state.tab === 'gear' && (e.key === 'ArrowDown' || e.key === 'j')) {
            _state.selectedIndex += 1;
            _state.inspSource = 'pack';
            render();
            e.preventDefault();
            return true;
        }
        if (_state.tab === 'gear' && (e.key === 'ArrowUp' || e.key === 'k')) {
            _state.selectedIndex = Math.max(0, _state.selectedIndex - 1);
            _state.inspSource = 'pack';
            render();
            e.preventDefault();
            return true;
        }
        if (e.key === 'Enter' && _state.tab === 'gear') {
            const list = filterItemsList(getSubTabItems(_state.frame));
            const item = list[_state.selectedIndex];
            if (item) handlePrimaryItemAction(item, _state.subTab);
            e.preventDefault();
            return true;
        }
        if (_state.tab === 'gear' && /^[a-z]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const list = filterItemsList(getSubTabItems(_state.frame));
            const hit = list.find((it) => validItemKey(it).toLowerCase() === e.key);
            if (hit) {
                handlePrimaryItemAction(hit, _state.subTab);
                e.preventDefault();
                return true;
            }
        }
        return true;
    }

    return Object.freeze({
        resolveItemCategory,
        detectRarityClass,
        resolveSocketCameraPreset,
        buildHeroStatsVm,
        buildSpellsVm,
        resolveEquipSlots,
        show,
        hide,
        close: hide,
        refresh,
        render,
        isOpen: () => _state.open,
        handleKeyDown,
        switchToClassicCrt
    });
});
