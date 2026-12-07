/**
 * survival-strip-adapter.js — Wave 6E 9-Realm Unified Survival Status Adapter
 * Digest-gated normalization for Hunger, Sil-Q Song/Voice/Light, DCSS Piety/Contam,
 * NetHack Alignment/Luck/Burden, Hengband/FCB Karma/Shape, and RYOD Curse/Energy.
 * Pure UMD module gated by YASD_FLAGS.SURVIVAL_STRIP_9REALM.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.SurvivalStripAdapter = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    let _lastSig = '';

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.SURVIVAL_STRIP_9REALM !== false;
    }

    function extractBadges(frame, realm) {
        if (!frame || !frame.player) return [];
        const p = frame.player;
        const r = String(realm || frame.realm || p.realm || 'angband').toLowerCase();
        const badges = [];

        if (p.food_status || p.hunger || p.food !== undefined || p.nutrition !== undefined) {
            const label = (p.food_status || p.hunger) ? String(p.food_status || p.hunger) : (Number(p.food ?? p.nutrition ?? 100) < 25 ? 'Hungry' : 'Fed');
            badges.push({ k: 'food', label: label, tone: /starv|faint|weak|hungry/i.test(label) ? 'warn' : 'ok' });
        }

        if (r === 'silq') {
            const song = p.song_name || p.song || p.active_song;
            if (song && Number(song) !== 100) badges.push({ k: 'song', label: `♫ ${song}`, tone: 'arc' });
            const voice = p.voice !== undefined ? p.voice : p.sp;
            if (voice !== undefined) badges.push({ k: 'voice', label: `Vo ${voice}`, tone: 'info' });
            if (p.stealth !== undefined) badges.push({ k: 'stl', label: `Stl ${p.stealth}`, tone: 'ok' });
        } else if (r === 'dcss') {
            const god = p.god || p.deity || p.religion;
            const piety = p.piety_stars !== undefined ? p.piety_stars : p.piety;
            if (god && !/^none$/i.test(god)) badges.push({ k: 'god', label: `${god}${piety !== undefined && piety !== '' ? ' ★' + piety : ''}`, tone: 'arc' });
            if (p.contam) badges.push({ k: 'contam', label: `Contam ${p.contam}`, tone: 'warn' });
        } else if (r === 'nethack') {
            const align = p.alignment || p.align;
            if (align) badges.push({ k: 'align', label: String(align), tone: 'info' });
            if (p.luck !== undefined) badges.push({ k: 'luck', label: `Luck ${p.luck}`, tone: p.luck < 0 ? 'warn' : 'ok' });
            const enc = p.encumbrance || p.burden;
            if (enc && !/^unencumbered$/i.test(String(enc))) badges.push({ k: 'enc', label: String(enc), tone: 'warn' });
        } else if (r === 'hengband' || r === 'frogcomposband') {
            if (p.virtue || p.karma !== undefined) badges.push({ k: 'karma', label: String(p.virtue || `Karma ${p.karma}`), tone: 'info' });
            if (p.mimic_form || p.shape) badges.push({ k: 'form', label: String(p.mimic_form || p.shape), tone: 'arc' });
        } else if (r === 'ryod') {
            const rs = frame.ryodStory;
            if (rs) {
                badges.push({ k: 'ryod_act', label: `📖 Act ${rs.actRoman || 'I'}`, tone: 'arc', codex: true });
                const tc = Array.isArray(rs.discoveredTablets) ? rs.discoveredTablets.length : 0;
                badges.push({ k: 'ryod_lore', label: `📜 Lore ${tc}/${rs.totalTablets || 6}`, tone: tc >= 3 ? 'ok' : 'info', codex: true });
                if (rs.trueNameUnlocked && !rs.trueNameInvoked) badges.push({ k: 'ryod_tn', label: '🗣️ True Name [N]', tone: 'arc', codex: true });
            }
            if (p.floor_curse || p.curse) badges.push({ k: 'curse', label: String(p.floor_curse || p.curse), tone: 'warn' });
        } else if (r === 'brogue') {
            const lit = p.light !== undefined ? p.light : p.cur_light;
            if (lit !== undefined) badges.push({ k: 'light', label: `Lit ${lit}`, tone: 'info' });
        }

        const lightVal = p.cur_light !== undefined ? p.cur_light : p.light;
        if (r !== 'brogue' && typeof lightVal === 'number' && lightVal <= 0 && Number(p.depth || 0) > 0) {
            badges.push({ k: 'dark', label: 'Dark (0)', tone: 'danger' });
        }
        return badges.slice(0, 5);
    }

    function ensureMountEl() {
        if (typeof document === 'undefined' || !document.body) return null;
        let el = document.getElementById('yasd-survival-strip');
        if (!el) {
            el = document.createElement('div');
            el.id = 'yasd-survival-strip';
            el.className = 'w6-survival-strip';
            el.setAttribute('aria-live', 'polite');
            document.body.appendChild(el);
        }
        return el;
    }

    function sync(frame, realm) {
        if (!isEnabled()) return null;
        const el = ensureMountEl();
        if (!el) return null;
        const inPlay = Boolean(frame && frame.phase === 'play' && !(frame.ui && frame.ui.overlay > 0));
        const rLower = String(realm || (frame && (frame.realm || frame.player?.realm)) || '').toLowerCase();
        if (rLower === 'ryod' && root && root.RyodStoryUI && typeof root.RyodStoryUI.onFrame === 'function') {
            root.RyodStoryUI.onFrame(frame);
        }
        if (!inPlay) {
            if (_lastSig !== 'hidden') {
                _lastSig = 'hidden';
                el.style.display = 'none';
            }
            return [];
        }
        const badges = extractBadges(frame, realm);
        const sig = badges.map((b) => `${b.k}:${b.label}:${b.tone}`).join('|');
        if (sig === _lastSig) return badges;
        _lastSig = sig;
        el.style.display = badges.length > 0 ? 'flex' : 'none';
        el.textContent = '';
        for (let i = 0; i < badges.length; i++) {
            const b = badges[i];
            const span = document.createElement('span');
            span.className = `w6-surv-badge tone-${b.tone}`;
            span.textContent = b.label;
            if (b.codex) {
                span.style.cursor = 'pointer';
                span.title = 'Open Campaign Codex [~]';
                span.addEventListener('click', () => {
                    if (root && root.RyodStoryUI && typeof root.RyodStoryUI.openCodex === 'function') root.RyodStoryUI.openCodex();
                });
            }
            el.appendChild(span);
        }
        return badges;
    }

    return {
        isEnabled,
        extractBadges,
        sync
    };
});
