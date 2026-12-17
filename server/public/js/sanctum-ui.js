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
        cmd: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
        pack: ['M6 7h12v13H6z', 'M9 7V5a3 3 0 0 1 6 0v2'],
        crt: ['M3 4h18v12H3z', 'M8 20h8', 'M12 16v4'],
        close: ['M6 6l12 12', 'M18 6L6 18']
    });

    const SOCKET_DEFS = Object.freeze([
        { id: 'melee', label: 'Main Hand', col: 'left', icon: 'sword', hints: ['wielding', 'weapon', 'melee', 'blade', 'axe', 'mace'] },
        { id: 'light', label: 'Light', col: 'left', icon: 'light', hints: ['light', 'torch', 'lantern', 'phial'] },
        { id: 'cloak', label: 'Cloak', col: 'left', icon: 'cloak', hints: ['cloak', 'about body', 'mantle'] },
        { id: 'head', label: 'Head', col: 'left', icon: 'helm', hints: ['head', 'helm', 'crown', 'hat', 'cap'] },
        { id: 'hands', label: 'Hands', col: 'left', icon: 'hands', hints: ['hands', 'glove', 'gauntlet', 'cestus'] },
        { id: 'ring1', label: 'Left Ring', col: 'left', icon: 'ring', hints: ['left hand', 'on finger', 'ring'] },
        { id: 'bow', label: 'Ranged', col: 'right', icon: 'bow', hints: ['shooting', 'bow', 'sling', 'xbow', 'launcher'] },
        { id: 'shield', label: 'Off-Hand', col: 'right', icon: 'shield', hints: ['arm', 'shield', 'off-hand', 'secondary'] },
        { id: 'body', label: 'Body Armor', col: 'right', icon: 'armor', hints: ['body', 'armor', 'armour', 'mail', 'robe'] },
        { id: 'amulet', label: 'Amulet', col: 'right', icon: 'amulet', hints: ['neck', 'amulet', 'collar', 'torc'] },
        { id: 'feet', label: 'Feet', col: 'right', icon: 'feet', hints: ['feet', 'boot', 'greave', 'sandal'] },
        { id: 'ring2', label: 'Right Ring', col: 'right', icon: 'ring', hints: ['right hand', 'ring'] }
    ]);

    const _state = {
        open: false,
        tab: 'gear',
        subTab: 'pack',
        category: 'all',
        search: '',
        cmdSearch: '',
        selectedSlotId: 'melee',
        selectedIndex: 0,
        frame: null,
        realm: 'angband',
        lastDigest: '',
        invokerEl: null
    };

    let _rootEl = null;
    let _stageEl = null;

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

    function sendKey(spec) {
        const app = getApp();
        if (app.network && typeof app.network.sendKey === 'function') {
            app.network.sendKey(spec);
            return true;
        }
        return false;
    }

    function getPlayer(frame) {
        const f = frame || _state.frame || getApp().lastFrame || null;
        return (f && f.player) ? f.player : {};
    }

    function resolveItemCategory(item) {
        if (!item) return 'tools';
        const is = getItemSheet();
        if (is && typeof is.resolveEquipSlotCategory === 'function') {
            const cat = String(is.resolveEquipSlotCategory(item) || '').toLowerCase();
            if (cat === 'weapon' || cat === 'melee' || cat === 'bow' || cat === 'ammo') return 'weapons';
            if (cat === 'armor' || cat === 'shield' || cat === 'body' || cat === 'cloak' || cat === 'head' || cat === 'hands' || cat === 'feet') return 'armor';
            if (cat === 'ring' || cat === 'amulet' || cat === 'jewelry') return 'jewelry';
        }
        const g = String(item.glyph || item.c || '');
        const s = String(item.name || item.desc || '').toLowerCase();
        if (/[|(\/\\}]/.test(g) || /\b(sword|blade|dagger|axe|mace|hammer|spear|bow|sling|arrow|bolt|staff|wand)\b/.test(s)) {
            if (/\b(wand|staff)\b/.test(s)) return 'tools';
            return 'weapons';
        }
        if (/[\[\]()]/.test(g) || /\b(armor|armour|mail|plate|robe|cloak|helm|crown|cap|boot|glove|gauntlet|shield|buckler)\b/.test(s)) return 'armor';
        if (/[!?~_,]/.test(g) || /\b(potion|scroll|food|ration|bread|mushroom|herb|flask)\b/.test(s)) return 'consumables';
        if (/[="]/.test(g) || /\b(ring|amulet|necklace|torc|medallion)\b/.test(s)) return 'jewelry';
        return 'tools';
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
        const depth = Number((frame && frame.depth) ?? p.depth ?? 0);
        const hp = `${p.hp ?? '?'} / ${p.maxHp ?? p.mhp ?? '?'}`;
        const spVal = p.sp !== undefined ? `${p.sp}/${p.maxSp ?? p.msp ?? p.sp}` : null;
        const cells = [
            { k: 'LVL', v: String(p.lev ?? p.level ?? 1) },
            { k: 'HP', v: hp }
        ];
        if (spVal !== null) cells.push({ k: 'SP', v: spVal });
        cells.push({ k: 'AC', v: String(p.ac ?? p.armour ?? 0) });

        if (r === 'silq' && (p.melee !== undefined || p.evasion !== undefined)) {
            if (p.melee !== undefined) cells.push({ k: 'MEL', v: String(p.melee) });
            if (p.archery !== undefined) cells.push({ k: 'ARC', v: String(p.archery) });
            if (p.evasion !== undefined) cells.push({ k: 'EVN', v: String(p.evasion) });
            if (p.stealth !== undefined) cells.push({ k: 'STL', v: String(p.stealth) });
            if (p.perception !== undefined) cells.push({ k: 'PER', v: String(p.perception) });
            if (p.will !== undefined) cells.push({ k: 'WIL', v: String(p.will) });
        } else {
            const stats = Array.isArray(p.stats) ? p.stats : null;
            const labels = ['STR', 'INT', 'WIS', 'DEX', 'CON', 'CHR'];
            for (let i = 0; i < labels.length; i++) {
                const raw = p[labels[i].toLowerCase()] ?? (stats && stats[i]);
                if (raw !== undefined && raw !== null) cells.push({ k: labels[i], v: String(raw) });
            }
        }
        cells.push({ k: depth === 0 ? 'TOWN' : 'DLVL', v: depth === 0 ? 'Town' : `${depth * 50}ft` });
        return {
            title: String(p.name || 'Wanderer'),
            subtitle: [p.race || '', p.class || p.klass || '', r.toUpperCase()].filter(Boolean).join(' - '),
            gold: Number(p.au ?? p.gold ?? 0),
            cells
        };
    }

    function classifySocketForItem(item, usedIds) {
        const slotHint = String(item.slot || item.slotLabel || item.where || '').toLowerCase();
        const nameHint = String(item.name || item.desc || '').toLowerCase();
        const combined = `${slotHint} ${nameHint}`;
        if (/\b(ring|finger)\b/.test(combined)) {
            if (!usedIds.has('ring1')) return 'ring1';
            if (!usedIds.has('ring2')) return 'ring2';
        }
        for (let i = 0; i < SOCKET_DEFS.length; i++) {
            const def = SOCKET_DEFS[i];
            if (def.id === 'ring1' || def.id === 'ring2') continue;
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
        const assigned = new Map();
        const extras = [];
        for (let i = 0; i < equip.length; i++) {
            const it = equip[i];
            if (!it) continue;
            const sid = classifySocketForItem(it, assigned);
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
        return { sockets, extras, realm: String(realm || 'angband').toLowerCase() };
    }

    function buildSpellsVm(frame, realm, overrideSpells) {
        const r = String(realm || (frame && frame.realm) || 'angband').toLowerCase();
        const p = getPlayer(frame);
        const app = getApp();
        const raw = Array.isArray(overrideSpells) ? overrideSpells
            : (Array.isArray(p.spells) ? p.spells : (Array.isArray(app.lastSpells) ? app.lastSpells : []));
        const items = raw.map((sp, idx) => ({
            key: String(sp.key || sp.letter || String.fromCharCode(97 + (idx % 26))),
            name: String(sp.name || sp.desc || `Ability ${idx + 1}`),
            level: sp.level ?? sp.lev ?? '',
            cost: sp.mana ?? sp.cost ?? sp.sp ?? '',
            fail: sp.fail ?? '',
            info: String(sp.info || sp.effect || sp.status || ''),
            bookKey: sp.bookKey || sp.book || '',
            realm: r
        }));

        const actions = r === 'silq'
            ? [
                { id: 'song', label: 'Sing Song', key: 'S' },
                { id: 'smith', label: 'Smith Craft', key: '0' },
                { id: 'special', label: 'Abilities', key: '\t' }
            ]
            : [
                { id: 'cast', label: 'Cast / Evoke', key: 'm' },
                { id: 'study', label: 'Study Tome', key: 'G' },
                { id: 'browse', label: 'Browse Book', key: 'b' },
                { id: 'pray', label: 'Pray / Channel', key: 'p' }
            ];
        return { realm: r, actions, items };
    }

    function getSubTabItems(frame) {
        const p = getPlayer(frame);
        if (_state.subTab === 'quiver') return Array.isArray(p.quiver) ? p.quiver : [];
        if (_state.subTab === 'ground') return Array.isArray(p.floor) ? p.floor : (Array.isArray(p.ground) ? p.ground : []);
        return Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : []);
    }

    function filterItemsList(rawList) {
        const q = _state.search.trim().toLowerCase();
        return rawList.filter((it) => {
            if (!it) return false;
            if (_state.category !== 'all' && resolveItemCategory(it) !== _state.category) return false;
            if (q && !String(it.name || it.desc || '').toLowerCase().includes(q)) return false;
            return true;
        });
    }

    function ensureDom() {
        if (_rootEl && typeof document !== 'undefined' && document.body.contains(_rootEl)) return _rootEl;
        if (typeof document === 'undefined') return null;
        if (typeof root.__ensureSanctumUI === 'function') {
            try { root.__ensureSanctumUI(); } catch (_) {}
        }
        let existing = document.getElementById('yasd-sanctum-root');
        if (existing) existing.remove();

        const overlay = el('section', 'sanctum-root hidden');
        overlay.id = 'yasd-sanctum-root';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Character Sanctum');
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) hide();
        });

        const shell = el('div', 'sanctum-shell');
        overlay.appendChild(shell);
        document.body.appendChild(overlay);
        _rootEl = overlay;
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
        const eq = getPlayerEquip(p).map((x) => (x && (x.name || x.desc || '')) || '').join('|');
        const invSrc = Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : []);
        const inv = invSrc.map((x) => (x && (x.name || x.desc || '')) || '').join('|');
        return `${r}:${p.hp ?? ''}/${p.maxHp ?? p.mhp ?? ''}:${p.sp ?? ''}:${p.au ?? p.gold ?? 0}:${eq}::${inv}`;
    }

    function handlePrimaryItemAction(item, sourceType) {
        const is = getItemSheet();
        const k = item && (item.key || item.slot);
        if (!item) return;
        const tabArg = sourceType === 'equip' ? 'gear' : (sourceType || 'pack');
        const vmMap = getItemViewModelMap(_state.frame, _state.realm, tabArg);
        const vm = lookupItemVm(vmMap, item);
        const verbs = vm && Array.isArray(vm.validVerbs) ? vm.validVerbs : [];
        const primaryVerb = verbs.find((v) => v && v.primary && !v.disabled) || verbs.find((v) => v && !v.disabled);
        if (sourceType === 'equip') {
            if (is && typeof is.executeVerb === 'function' && primaryVerb) {
                is.executeVerb(vm || item, primaryVerb, _state.realm);
                const pd = getPaperdoll();
                if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
                return;
            }
            if (k && sendKey('t')) {
                setTimeout(() => sendKey(k), 40);
                const pd = getPaperdoll();
                if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
            }
            return;
        }
        if (is && typeof is.executeVerb === 'function') {
            const verb = primaryVerb || { id: 'wield', key: 'w', label: 'Equip / Use' };
            is.executeVerb(vm || item, verb, _state.realm);
            const pd = getPaperdoll();
            if (pd && typeof pd.pulseEquipEffect === 'function') pd.pulseEquipEffect();
            return;
        }
        if (k) {
            sendKey('w');
            setTimeout(() => sendKey(k), 40);
        }
    }

    function renderGearTab(shell) {
        const frame = _state.frame;
        const player = getPlayer(frame);
        const body = el('div', 'sanctum-body-gear');

        // Column 1: PoE 3D Paperdoll Arena + Stats Bar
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
        const bZoomIn = el('button', 'sanctum-mini-btn', '+');
        bZoomIn.type = 'button';
        bZoomIn.title = 'Zoom In';
        bZoomIn.addEventListener('click', () => { const pd = getPaperdoll(); if (pd) pd.adjustZoom(-0.14); });
        const bReset = el('button', 'sanctum-mini-btn', 'Reset');
        bReset.type = 'button';
        bReset.addEventListener('click', () => { const pd = getPaperdoll(); if (pd) pd.resetCamera(); });
        const bZoomOut = el('button', 'sanctum-mini-btn', '-');
        bZoomOut.type = 'button';
        bZoomOut.title = 'Zoom Out';
        bZoomOut.addEventListener('click', () => { const pd = getPaperdoll(); if (pd) pd.adjustZoom(0.14); });
        ctrls.append(bZoomIn, bReset, bZoomOut);
        stageWrap.appendChild(ctrls);

        const resolved = resolveEquipSlots(player, _state.realm);
        let selectedEquipItem = null;
        for (let i = 0; i < resolved.sockets.length; i++) {
            const s = resolved.sockets[i];
            const btn = el('button', 'sanctum-socket');
            btn.type = 'button';
            btn.dataset.slot = s.id;
            if (!s.item) btn.classList.add('empty');
            else {
                const rc = detectRarityClass(s.item);
                if (rc) btn.classList.add(rc);
            }
            if (_state.selectedSlotId === s.id) {
                btn.classList.add('selected');
                selectedEquipItem = s.item;
            }
            btn.appendChild(svgEl(s.icon, 16, 'sock-ico'));
            const meta = el('span', 'sock-meta');
            meta.appendChild(el('span', 'sock-lbl', s.label));
            meta.appendChild(el('span', 'sock-val', s.item ? (s.item.name || s.item.desc || 'Equipped') : 'Empty'));
            btn.appendChild(meta);
            btn.addEventListener('click', () => {
                _state.selectedSlotId = s.id;
                render();
            });
            if (s.col === 'left') leftCol.appendChild(btn);
            else rightCol.appendChild(btn);
        }

        arena.append(leftCol, stageWrap, rightCol);
        pdCol.appendChild(arena);

        if (resolved.extras.length > 0) {
            const exBar = el('div', 'sanctum-extra-sockets');
            for (let i = 0; i < resolved.extras.length; i++) {
                const ex = resolved.extras[i];
                const pill = el('button', 'sanctum-cat-pill', `${ex.key ? `[${ex.key}] ` : ''}${ex.name || ex.desc || 'Gear'}`);
                pill.type = 'button';
                pill.addEventListener('click', () => handlePrimaryItemAction(ex, 'equip'));
                exBar.appendChild(pill);
            }
            pdCol.appendChild(exBar);
        }

        const statsVm = buildHeroStatsVm(frame, _state.realm);
        const statsBar = el('div', 'sanctum-stats-bar');
        for (let i = 0; i < statsVm.cells.length; i++) {
            const cell = el('div', 'sanctum-stat-cell');
            cell.appendChild(el('span', 'st-k', statsVm.cells[i].k));
            cell.appendChild(el('span', 'st-v', statsVm.cells[i].v));
            statsBar.appendChild(cell);
        }
        pdCol.appendChild(statsBar);

        // Column 2: Pack / Quiver / Ground + Search & Filter
        const packCol = el('div', 'sanctum-pack-col');
        const packHead = el('div', 'sanctum-pack-head');
        const subTabs = el('div', 'sanctum-subtabs');
        const stList = [
            { id: 'pack', label: 'Pack' },
            { id: 'quiver', label: 'Quiver' },
            { id: 'ground', label: 'Floor' }
        ];
        for (let i = 0; i < stList.length; i++) {
            const st = stList[i];
            const b = el('button', `sanctum-subtab${_state.subTab === st.id ? ' active' : ''}`, st.label);
            b.type = 'button';
            b.addEventListener('click', () => {
                _state.subTab = st.id;
                _state.selectedIndex = 0;
                render();
            });
            subTabs.appendChild(b);
        }
        const searchIn = el('input', 'sanctum-search');
        searchIn.id = 'sanctum-search';
        searchIn.type = 'search';
        searchIn.placeholder = 'Filter items...';
        searchIn.value = _state.search;
        searchIn.addEventListener('input', (e) => {
            _state.search = e.target.value || '';
            _state.selectedIndex = 0;
            render();
        });
        packHead.append(subTabs, searchIn);
        packCol.appendChild(packHead);

        const catBar = el('div', 'sanctum-cat-bar');
        const cats = [
            { id: 'all', label: 'All' },
            { id: 'weapons', label: 'Weapons' },
            { id: 'armor', label: 'Armor' },
            { id: 'consumables', label: 'Supplies' },
            { id: 'jewelry', label: 'Relics' }
        ];
        for (let i = 0; i < cats.length; i++) {
            const c = cats[i];
            const cp = el('button', `sanctum-cat-pill${_state.category === c.id ? ' active' : ''}`, c.label);
            cp.type = 'button';
            cp.addEventListener('click', () => {
                _state.category = c.id;
                _state.selectedIndex = 0;
                render();
            });
            catBar.appendChild(cp);
        }
        packCol.appendChild(catBar);

        const filtered = filterItemsList(getSubTabItems(frame));
        if (_state.selectedIndex >= filtered.length) _state.selectedIndex = Math.max(0, filtered.length - 1);

        const listBox = el('div', 'sanctum-item-list');
        if (filtered.length === 0) {
            listBox.appendChild(el('div', 'sanctum-empty', 'No matching items in this container.'));
        } else {
            const is = getItemSheet();
            for (let i = 0; i < filtered.length; i++) {
                const it = filtered[i];
                const row = el('button', `sanctum-item-row${i === _state.selectedIndex ? ' selected' : ''}`);
                row.type = 'button';
                const rc = detectRarityClass(it);
                if (rc) row.classList.add(rc);
                if (it.key) row.appendChild(el('kbd', 'sanctum-kbd', String(it.key)));
                row.appendChild(el('span', 'sanctum-item-name', String(it.name || it.desc || 'Unknown item')));
                if (is && typeof is.compareWithEquipped === 'function') {
                    const cmp = is.compareWithEquipped(it, getPlayerEquip(player));
                    if (cmp && cmp.summary) {
                        const badge = el('span', 'sanctum-cmp', cmp.summary);
                        if (cmp.isBetter === true) badge.classList.add('up');
                        else if (cmp.isBetter === false) badge.classList.add('dn');
                        row.appendChild(badge);
                    }
                }
                row.addEventListener('click', () => {
                    _state.selectedIndex = i;
                    render();
                });
                row.addEventListener('dblclick', () => handlePrimaryItemAction(it, _state.subTab));
                listBox.appendChild(row);
            }
        }
        packCol.appendChild(listBox);

        // Column 3: Inspector & Quick-Slot Bindings
        const inspCol = el('div', 'sanctum-insp-col');
        inspCol.id = 'sanctum-inspector';
        const packSelected = filtered[_state.selectedIndex] || null;
        const inspTarget = packSelected || selectedEquipItem || null;
        const inspTabArg = packSelected ? _state.subTab : 'gear';
        if (!inspTarget) {
            inspCol.appendChild(el('div', 'sanctum-empty', 'Select an equipment socket or pack item to inspect actions and compare stats.'));
        } else {
            const is = getItemSheet();
            const vmMap = getItemViewModelMap(frame, _state.realm, inspTabArg);
            const vm = lookupItemVm(vmMap, inspTarget);
            const inspBox = el('div', 'sanctum-insp-box');
            const titleEl = el('h3', 'sanctum-insp-title', String((vm && vm.name) || inspTarget.name || inspTarget.desc || 'Item'));
            const rc = detectRarityClass(inspTarget);
            if (rc) titleEl.classList.add(rc);
            inspBox.appendChild(titleEl);

            const metaLine = [
                inspTarget.key || (vm && vm.letter) ? `Slot [${inspTarget.key || vm.letter}]` : '',
                inspTarget.weight ? `${inspTarget.weight} lb` : '',
                resolveItemCategory(inspTarget).toUpperCase(),
                (vm && vm.bucInfo && vm.bucInfo.label) ? vm.bucInfo.label : ''
            ].filter(Boolean).join(' - ');
            inspBox.appendChild(el('div', 'sanctum-hero-sub', metaLine));

            const cmp = (vm && vm.compare) || (is && typeof is.compareWithEquipped === 'function' ? is.compareWithEquipped(inspTarget, getPlayerEquip(player)) : null);
            if (cmp && (cmp.detail || cmp.summary)) {
                inspBox.appendChild(el('div', 'sanctum-hero-sub', String(cmp.detail || cmp.summary)));
            }

            const verbGrid = el('div', 'sanctum-verb-grid');
            const verbs = (vm && Array.isArray(vm.validVerbs) && vm.validVerbs.length > 0)
                ? vm.validVerbs
                : [
                    { id: 'wield', key: 'w', label: 'Equip / Use', primary: true },
                    { id: 'examine', key: 'I', label: 'Examine' },
                    { id: 'drop', key: 'd', label: 'Drop' },
                    { id: 'takeoff', key: 't', label: 'Remove' }
                ];
            for (let i = 0; i < verbs.length; i++) {
                const v = verbs[i];
                const vb = el('button', `sanctum-verb-btn${v.primary ? ' primary' : ''}${v.disabled ? ' disabled' : ''}`, v.label || v.id);
                vb.type = 'button';
                vb.disabled = Boolean(v.disabled);
                vb.addEventListener('click', () => {
                    if (is && typeof is.executeVerb === 'function') is.executeVerb(vm || inspTarget, v, _state.realm);
                    else handlePrimaryItemAction(inspTarget, inspTabArg);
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
                const isBound = bound && bound.item && (bound.item.name === inspTarget.name || bound.item.letter === inspTarget.key);
                const qb = el('button', `sanctum-subtab${isBound ? ' active' : ''}`, String(qIdx));
                qb.type = 'button';
                qb.addEventListener('click', () => {
                    if (is && typeof is.bindQuickSlot === 'function') {
                        is.bindQuickSlot(qIdx, vm || { name: inspTarget.name, letter: inspTarget.key, tval: inspTarget.tval, raw: inspTarget }, primaryVerb);
                    }
                    render();
                });
                qsRow.appendChild(qb);
            }
            inspBox.appendChild(qsRow);
            inspCol.appendChild(inspBox);
        }

        body.append(pdCol, packCol, inspCol);
        shell.appendChild(body);

        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') {
            pd.setActive(true, _stageEl);
            pd.sync(player, _state.realm, getApp().dungeon);
        }
    }

    function renderSpellsTab(shell) {
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);

        const wrap = el('div', 'sanctum-body-spells');
        const vm = buildSpellsVm(_state.frame, _state.realm);
        const actions = el('div', 'sanctum-magic-actions');
        const pillRow = el('div', 'sanctum-subtabs');
        for (let i = 0; i < vm.actions.length; i++) {
            const act = vm.actions[i];
            const b = el('button', 'sanctum-magic-pill');
            b.type = 'button';
            b.appendChild(svgEl('spell', 14));
            b.appendChild(el('span', null, act.label));
            b.appendChild(el('kbd', 'sanctum-kbd', act.key === '\t' ? 'Tab' : act.key));
            b.addEventListener('click', () => {
                hide();
                sendKey(act.key === '\t' ? 'tab' : act.key);
            });
            pillRow.appendChild(b);
        }
        actions.appendChild(pillRow);
        actions.appendChild(el('div', 'sanctum-hero-sub', `${vm.realm.toUpperCase()} Grimoire`));
        wrap.appendChild(actions);

        const grid = el('div', 'sanctum-spell-grid');
        if (vm.items.length === 0) {
            grid.appendChild(el('div', 'sanctum-empty', 'No spells indexed in active prompt yet. Use Cast / Browse / Study above or open a spellbook in 3D.'));
        } else {
            for (let i = 0; i < vm.items.length; i++) {
                const sp = vm.items[i];
                const card = el('button', 'sanctum-spell-card');
                card.type = 'button';
                card.appendChild(el('kbd', 'sanctum-kbd', sp.key));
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
                    if (sp.bookKey) {
                        sendKey(sp.bookKey);
                        setTimeout(() => sendKey(sp.key), 50);
                    } else {
                        sendKey(sp.key);
                    }
                });
                grid.appendChild(card);
            }
        }
        wrap.appendChild(grid);
        shell.appendChild(wrap);
    }

    function renderCommandsTab(shell) {
        const pd = getPaperdoll();
        if (pd && typeof pd.setActive === 'function') pd.setActive(false, null);

        const wrap = el('div', 'sanctum-body-commands');
        const bar = el('div', 'sanctum-cmd-bar');
        bar.appendChild(el('div', 'sanctum-hero-sub', `All ${String(_state.realm || 'angband').toUpperCase()} Engine Actions`));
        const cmdSearch = el('input', 'sanctum-search');
        cmdSearch.id = 'sanctum-cmd-search';
        cmdSearch.type = 'search';
        cmdSearch.placeholder = 'Search commands (cast, search, drop...)';
        cmdSearch.value = _state.cmdSearch;
        cmdSearch.addEventListener('input', (e) => {
            _state.cmdSearch = e.target.value || '';
            render();
        });
        bar.appendChild(cmdSearch);
        wrap.appendChild(bar);

        const cp = getCommandPalette();
        const rawCmds = (cp && typeof cp.listForRealm === 'function')
            ? cp.listForRealm(_state.realm)
            : (cp && typeof cp.getCommandsForRealm === 'function' ? cp.getCommandsForRealm(_state.realm) : []);
        const filtered = (cp && typeof cp.filterCommands === 'function')
            ? cp.filterCommands(rawCmds, _state.cmdSearch)
            : rawCmds;

        const grid = el('div', 'sanctum-cmd-grid');
        if (!filtered || filtered.length === 0) {
            grid.appendChild(el('div', 'sanctum-empty', 'No matching realm commands found.'));
        } else {
            for (let i = 0; i < filtered.length; i++) {
                const c = filtered[i];
                const card = el('button', 'sanctum-cmd-card');
                card.type = 'button';
                card.appendChild(el('kbd', 'sanctum-kbd', String(c.keyLabel || c.key || c.keys || '?')));
                const txt = el('div', 'cmd-txt');
                txt.appendChild(el('div', 'cmd-name', String(c.label || c.name || c.id || 'Action')));
                txt.appendChild(el('div', 'cmd-desc', String(c.desc || c.category || 'Execute realm command')));
                card.appendChild(txt);
                card.addEventListener('click', () => {
                    hide();
                    if (cp && typeof cp.execute === 'function') cp.execute(c, _state.realm);
                    else if (c.key) sendKey(c.key);
                });
                grid.appendChild(card);
            }
        }
        wrap.appendChild(grid);
        shell.appendChild(wrap);
    }

    function render() {
        if (!_state.open) return;
        const overlay = ensureDom();
        if (!overlay) return;
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
        const activeId = (activeEl && (activeEl.id === 'sanctum-search' || activeEl.id === 'sanctum-cmd-search')) ? activeEl.id : null;
        const selStart = activeId ? (activeEl.selectionStart || 0) : 0;
        const selEnd = activeId ? (activeEl.selectionEnd || 0) : 0;

        const shell = overlay.querySelector('.sanctum-shell');
        clearEl(shell);

        const statsVm = buildHeroStatsVm(_state.frame, _state.realm);
        const header = el('header', 'sanctum-header');

        const brand = el('div', 'sanctum-brand');
        const crest = el('div', 'sanctum-crest');
        crest.appendChild(svgEl('crest', 18));
        const titles = el('div');
        titles.appendChild(el('div', 'sanctum-hero-name', statsVm.title));
        titles.appendChild(el('div', 'sanctum-hero-sub', statsVm.subtitle));
        brand.append(crest, titles);

        const nav = el('nav', 'sanctum-nav');
        const tabs = [
            { id: 'gear', label: 'Character & Gear', kbd: '1', icon: 'armor' },
            { id: 'spells', label: 'Spells & Abilities', kbd: '2', icon: 'spell' },
            { id: 'commands', label: 'Commands', kbd: '3', icon: 'cmd' }
        ];
        for (let i = 0; i < tabs.length; i++) {
            const t = tabs[i];
            const btn = el('button', `sanctum-tab-btn${_state.tab === t.id ? ' active' : ''}`);
            btn.type = 'button';
            btn.dataset.tab = t.id;
            btn.appendChild(svgEl(t.icon, 14));
            btn.appendChild(el('span', null, t.label));
            btn.appendChild(el('kbd', null, t.kbd));
            btn.addEventListener('click', () => {
                _state.tab = t.id;
                render();
            });
            nav.appendChild(btn);
        }

        const actions = el('div', 'sanctum-header-actions');
        actions.appendChild(el('div', 'sanctum-gold-pill', `${statsVm.gold} Au`));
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

        actions.append(crtBtn, closeBtn);
        header.append(brand, nav, actions);
        shell.appendChild(header);

        if (_state.tab === 'spells') renderSpellsTab(shell);
        else if (_state.tab === 'commands') renderCommandsTab(shell);
        else renderGearTab(shell);

        if (activeId && typeof document !== 'undefined') {
            const restored = document.getElementById(activeId);
            if (restored && typeof restored.focus === 'function') {
                restored.focus();
                if (typeof restored.setSelectionRange === 'function') {
                    try { restored.setSelectionRange(selStart, selEnd); } catch (_) {}
                }
            }
        }
    }

    function show(frame, realm, invokerEl, initialTab) {
        const app = getApp();
        _state.open = true;
        _state.frame = frame || app.lastFrame || _state.frame;
        _state.realm = String(realm || (_state.frame && _state.frame.realm) || app.realm || 'angband').toLowerCase();
        _state.invokerEl = invokerEl || null;
        _state.lastDigest = computeFrameDigest(_state.frame, _state.realm);
        if (initialTab === 'gear' || initialTab === 'spells' || initialTab === 'commands') _state.tab = initialTab;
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
        const nextRealm = String(realm || (frame && frame.realm) || _state.realm).toLowerCase();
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
            hide();
            return true;
        }
        if (e.key === 'Tab' || (e.altKey && (e.key === 't' || e.key === 'T'))) {
            e.preventDefault();
            switchToClassicCrt();
            return true;
        }
        if (inInput) return true;

        if (e.key === '1') { _state.tab = 'gear'; render(); e.preventDefault(); return true; }
        if (e.key === '2') { _state.tab = 'spells'; render(); e.preventDefault(); return true; }
        if (e.key === '3') { _state.tab = 'commands'; render(); e.preventDefault(); return true; }
        if (e.key === 'ArrowDown' || e.key === 'j') {
            _state.selectedIndex += 1;
            render();
            e.preventDefault();
            return true;
        }
        if (e.key === 'ArrowUp' || e.key === 'k') {
            _state.selectedIndex = Math.max(0, _state.selectedIndex - 1);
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
        if (/^[a-z]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const list = filterItemsList(getSubTabItems(_state.frame));
            const hit = list.find((it) => String(it.key || '').toLowerCase() === e.key);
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
