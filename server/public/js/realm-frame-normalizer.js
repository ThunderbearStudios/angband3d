/**
 * realm-frame-normalizer.js — Canonical 9-Realm Frame & Inventory Normalizer
 *
 * Normalizes C-bridge and JS-cartridge frames (in place, with prototype-pollution scrubbing)
 * before ScreenContext, SanctumUI, SanctumMerchant, and HUD consume them. Also hosts Sanctum dispatch helpers.
 */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.RealmFrameNormalizer = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const CARTRIDGE_REALMS = new Set(['nethack', 'dcss', 'brogue', 'rogue', 'ryod']);
    const STAT_KEYS = ['str', 'int', 'wis', 'dex', 'con', 'chr', 'cha', 'gra'];
    const SKILL_KEYS = ['mel', 'arc', 'evn', 'stl', 'per', 'wil', 'smt', 'sng'];

    function isSafeKey(k) {
        return typeof k === 'string' && !FORBIDDEN_KEYS.has(k);
    }

    function validSingleLetter(raw) {
        if (typeof raw !== 'string') return '';
        const t = raw.trim();
        if (t.length === 1 && /^[\x21-\x7e]$/.test(t)) return t;
        return '';
    }

    function formatStatValue(entry, realm) {
        if (entry === undefined || entry === null) return '';
        const rc = (typeof window !== 'undefined' && window.RealmCartridge) || null;
        if (rc && typeof rc.formatStatValue === 'function') {
            try {
                const viaRc = rc.formatStatValue(entry, realm);
                if (viaRc !== undefined && viaRc !== null && String(viaRc).trim() !== '') {
                    return String(viaRc).trim();
                }
            } catch (_) {}
        }
        const r = String(realm || '').toLowerCase();
        const uses18Frac = (r === 'angband' || r === 'frogcomposband' || r === 'hengband');
        const fmtNum = (val) => {
            const n = Number(val);
            if (uses18Frac && Number.isFinite(n) && n > 18) {
                return n >= 118 ? '18/***' : `18/${String(Math.floor(n) - 18).padStart(2, '0')}`;
            }
            return String(val);
        };
        if (typeof entry === 'object') {
            if (entry.disp !== undefined && entry.disp !== null && String(entry.disp).trim() !== '') {
                return String(entry.disp).trim();
            }
            const v = entry.use ?? entry.cur ?? entry.val ?? entry.top ?? entry.max ?? entry.value;
            return v !== undefined && v !== null ? fmtNum(v) : '';
        }
        return fmtNum(entry);
    }

    function normalizeItem(raw) {
        if (!raw || typeof raw !== 'object') return raw;
        const letter = validSingleLetter(raw.letter) || validSingleLetter(raw.key);
        if (letter) {
            if (!validSingleLetter(raw.letter)) raw.letter = letter;
            if (!validSingleLetter(raw.key)) raw.key = letter;
        } else {
            if (raw.letter !== undefined && !validSingleLetter(raw.letter)) raw.letter = '';
            if (raw.key !== undefined && !validSingleLetter(raw.key)) raw.key = '';
        }
        const slotName = raw.slot_name || raw.slotName || raw.equip_slot || raw.slotLabel || raw.where || '';
        if (slotName && !raw.slot_name) raw.slot_name = String(slotName);
        if (!Number.isFinite(raw.weightLb)) {
            if (Number.isFinite(raw.weight_lb)) raw.weightLb = Math.round(raw.weight_lb * 10) / 10;
            else if (Number.isFinite(raw.weight)) raw.weightLb = Math.round((raw.weight / 10) * 10) / 10;
        }
        return raw;
    }

    function normalizeItemList(list) {
        if (!Array.isArray(list)) return [];
        for (let i = 0; i < list.length; i++) normalizeItem(list[i]);
        return list;
    }

    function extractStatsObject(player, realm) {
        const p = player || {};
        const r = String(realm || p.realm || 'angband').toLowerCase();
        const out = Object.create(null);
        const rawStats = p.stats;
        if (Array.isArray(rawStats)) {
            const order = ['str', 'int', 'wis', 'dex', 'con', 'chr'];
            for (let i = 0; i < order.length; i++) {
                if (rawStats[i] !== undefined && rawStats[i] !== null) out[order[i]] = rawStats[i];
            }
        } else if (rawStats && typeof rawStats === 'object') {
            for (const k of Object.keys(rawStats)) {
                if (isSafeKey(k)) out[k] = rawStats[k];
            }
        }
        for (let i = 0; i < STAT_KEYS.length; i++) {
            const k = STAT_KEYS[i];
            if (out[k] === undefined && p[k] !== undefined && isSafeKey(k)) out[k] = p[k];
        }
        if (r === 'nethack' && out.cha === undefined && out.chr !== undefined) out.cha = out.chr;
        if (out.chr === undefined && out.cha !== undefined) out.chr = out.cha;
        if (r === 'silq' && out.gra === undefined && p.gra !== undefined) out.gra = p.gra;
        return out;
    }

    function extractSkillsObject(player) {
        const p = player || {};
        const out = Object.create(null);
        const src = (p.skills && typeof p.skills === 'object' && !Array.isArray(p.skills)) ? p.skills : null;
        const fullNames = {
            mel: 'melee', arc: 'archery', evn: 'evasion', stl: 'stealth',
            per: 'perception', wil: 'will', smt: 'smithing', sng: 'song'
        };
        for (let i = 0; i < SKILL_KEYS.length; i++) {
            const k = SKILL_KEYS[i];
            if (src && src[k] !== undefined && isSafeKey(k)) out[k] = src[k];
            else if (p[fullNames[k]] !== undefined) out[k] = p[fullNames[k]];
            else if (p[k] !== undefined) out[k] = p[k];
        }
        return out;
    }

    function deduplicateWornFromInventory(inv, eq) {
        if (!Array.isArray(inv) || !Array.isArray(eq) || eq.length === 0) return inv;
        const eqKeys = new Set();
        const eqNames = new Map();
        for (let i = 0; i < eq.length; i++) {
            const e = eq[i];
            if (!e) continue;
            const l = validSingleLetter(e.letter || e.key);
            if (l) eqKeys.add(l);
            const nm = String(e.name || e.dname || '').trim().toLowerCase();
            if (nm) eqNames.set(nm, (eqNames.get(nm) || 0) + 1);
        }
        return inv.filter((it) => {
            if (!it) return false;
            const markedWorn = Boolean(it.worn || it.equipped || it.isEquipped);
            if (!markedWorn) return true;
            const l = validSingleLetter(it.letter || it.key);
            if (l && eqKeys.has(l)) return false;
            const nm = String(it.name || it.dname || '').trim().toLowerCase();
            if (nm && (eqNames.get(nm) || 0) > 0) {
                eqNames.set(nm, eqNames.get(nm) - 1);
                return false;
            }
            return true;
        });
    }

    function normalizeFrame(frame, realmHint) {
        if (!frame || typeof frame !== 'object') return frame;
        const r = String(realmHint || frame.realm || 'angband').toLowerCase();
        const p = frame.player;
        if (!p || typeof p !== 'object') return frame;

        const hpMax = p.hp_max ?? p.max_hp ?? p.maxHp ?? p.mhp;
        if (hpMax !== undefined && hpMax !== null) {
            if (p.hp_max === undefined) p.hp_max = hpMax;
            if (p.maxHp === undefined) p.maxHp = hpMax;
        }
        const spMax = p.sp_max ?? p.max_sp ?? p.maxSp ?? p.msp;
        if (spMax !== undefined && spMax !== null) {
            if (p.sp_max === undefined) p.sp_max = spMax;
            if (p.maxSp === undefined) p.maxSp = spMax;
        }
        if (p.gold !== undefined || p.au !== undefined) {
            const g = Number(p.au ?? p.gold ?? 0);
            if (Number.isFinite(g)) {
                if (p.au === undefined) p.au = g;
                if (p.gold === undefined) p.gold = g;
            }
        }

        if (Array.isArray(p.stats) || (p.stats && typeof p.stats === 'object')) {
            const obj = extractStatsObject(p, r);
            if (Object.keys(obj).length > 0 || Array.isArray(p.stats)) {
                p.stats = obj;
            }
        } else if (!p.stats) {
            const obj = extractStatsObject(p, r);
            if (Object.keys(obj).length > 0) p.stats = obj;
        }

        const eq = Array.isArray(p.equipment) ? p.equipment : (Array.isArray(p.equip) ? p.equip : null);
        if (eq) {
            normalizeItemList(eq);
            if (!Array.isArray(p.equipment)) p.equipment = eq;
        }
        const inv = Array.isArray(p.inventory) ? p.inventory : (Array.isArray(p.inv) ? p.inv : null);
        if (inv) {
            normalizeItemList(inv);
            const cleaned = (CARTRIDGE_REALMS.has(r) && eq) ? deduplicateWornFromInventory(inv, eq) : inv;
            p.inventory = cleaned;
            if (Array.isArray(p.inv)) p.inv = cleaned;
        }
        if (Array.isArray(p.quiver)) normalizeItemList(p.quiver);

        if (!Array.isArray(p.floor)) {
            if (Array.isArray(p.ground)) {
                p.floor = normalizeItemList(p.ground);
            } else if (Array.isArray(frame.objects) && p.x !== undefined && p.y !== undefined) {
                const here = frame.objects.filter((o) => o && o.x === p.x && o.y === p.y);
                if (here.length > 0) p.floor = normalizeItemList(here);
            }
        } else {
            normalizeItemList(p.floor);
        }

        return frame;
    }

    function canOpenSanctumState(app, lf, realm) {
        if (app && typeof app.isForceTerminal === 'function' && app.isForceTerminal()) return false;
        if (!lf || lf.phase !== 'play') return false;
        const p = lf.player || {};
        if (p.dead) return false;
        const r = String(realm || lf.realm || (app && app.realm) || 'angband').toLowerCase();
        const isCEng = r === 'angband' || r === 'silq' || r === 'frogcomposband' || r === 'hengband';
        const hpMax = Number(p.hp_max ?? p.maxHp ?? p.mhp ?? 0);
        if (hpMax > 0 && (isCEng ? Number(p.hp) < 0 : Number(p.hp) <= 0)) return false;
        return true;
    }

    function tryOpenSanctumBtn(verb, realm, invokerEl) {
        if (verb !== 'inven' && verb !== 'equip') return false;
        const f = typeof window !== 'undefined' ? window.YASD_FLAGS : null;
        if (f && f.SANCTUM_UI_V1 === false) return false;
        const subTab = verb === 'equip' ? 'gear' : 'pack';
        const app = typeof window !== 'undefined' ? window.__app : null;
        const lf = (app && app.lastFrame) || null;
        if (!canOpenSanctumState(app, lf, realm)) return false;
        if (typeof window !== 'undefined' && window.SanctumUI && typeof window.SanctumUI.show === 'function') {
            return Boolean(window.SanctumUI.show(lf, realm, invokerEl || null, 'gear', subTab));
        }
        if (typeof window !== 'undefined' && typeof window.__ensureSanctumUI === 'function') {
            window.__ensureSanctumUI().then(() => {
                const curApp = (typeof window !== 'undefined' && window.__app) || null;
                const curF = (curApp && curApp.lastFrame) || lf;
                if (window.SanctumUI && typeof window.SanctumUI.show === 'function' && canOpenSanctumState(curApp, curF, realm)) {
                    window.SanctumUI.show(curF, realm, invokerEl || null, 'gear', subTab);
                }
            }).catch(() => {});
            return true;
        }
        return false;
    }

    function tryOpenSanctumKey(key, realm) {
        if (key === 'i') return tryOpenSanctumBtn('inven', realm, null);
        const rk = typeof window !== 'undefined' ? window.RealmKeys : null;
        const eqKey = (rk && typeof rk.realmKey === 'function') ? rk.realmKey('equip', realm) : 'e';
        if (eqKey && key === eqKey) return tryOpenSanctumBtn('equip', realm, null);
        return false;
    }

    return Object.freeze({
        isSafeKey,
        validSingleLetter,
        formatStatValue,
        extractStatsObject,
        extractSkillsObject,
        normalizeItem,
        normalizeFrame,
        tryOpenSanctumBtn,
        tryOpenSanctumKey
    });
});
