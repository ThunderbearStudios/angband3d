/**
 * merchant-overlay.js — Wave 6E Diegetic 3D Shop / Forge / Service Card Overlay
 * Parses active store/service rows cleanly across Angband Town stores, Hengband/FCB buildings,
 * Sil-Q Forge, and NetHack/FCB/RYOD shops with an always-present "CRT" escape hatch.
 * Pure UMD module gated by YASD_FLAGS.MERCHANT_OVERLAY_3D.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.MerchantOverlay3D = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    let _dismissedSig = '';
    let _lastSig = '';

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.MERCHANT_OVERLAY_3D !== false;
    }

    function parseEntries(frame) {
        const term = frame && frame.term;
        if (!term || !Array.isArray(term.rows)) return { title: 'Merchant & Services', entries: [] };
        const entries = [];
        let title = 'Merchant & Services';
        for (let i = 0; i < term.rows.length; i++) {
            const r = term.rows[i];
            const txt = String((r && r.g) || '').trim();
            if (!txt) continue;
            if (i <= 2 && /(?:store|shop|armoury|temple|alchemy|magic|black market|inn|guild|forge|bldg|market)/i.test(txt)) {
                title = txt.slice(0, 64);
            }
            const m = txt.match(/^\s*([a-zA-Z0-9])\)\s+(.+)$/);
            if (m) {
                entries.push({ key: m[1], label: m[2].trim().slice(0, 72) });
            }
        }
        return { title, entries };
    }

    function ensureEl() {
        if (typeof document === 'undefined' || !document.body) return null;
        let el = document.getElementById('yasd-merchant-overlay');
        if (!el) {
            el = document.createElement('div');
            el.id = 'yasd-merchant-overlay';
            el.className = 'w6-merchant-overlay';
            el.setAttribute('role', 'region');
            el.setAttribute('aria-label', 'Merchant Store Overlay');
            document.body.appendChild(el);
        }
        return el;
    }

    function sync(frame) {
        if (!isEnabled()) return null;
        if (root && root.SanctumUI && typeof root.SanctumUI.isOpen === 'function' && root.SanctumUI.isOpen()) {
            root.SanctumUI.refresh(frame);
        }
        const el = ensureEl();
        if (!el) return null;
        const sc = root && root.ScreenContext;
        const isStore = Boolean(
            frame && frame.phase === 'play' && (
                frame.store || frame.inStore ||
                (frame.ui && frame.ui.prompt && frame.ui.prompt.kind === 'store') ||
                (sc && typeof sc.classify === 'function' && sc.classify(frame) && sc.classify(frame).mode === 'store')
            )
        );
        if (!isStore) {
            _dismissedSig = '';
            if (root && root.SanctumMerchant && typeof root.SanctumMerchant.hide === 'function') root.SanctumMerchant.hide();
            if (_lastSig !== 'hidden') {
                _lastSig = 'hidden';
                el.style.display = 'none';
            }
            return null;
        }
        const sanctumOn = !root || !root.YASD_FLAGS || root.YASD_FLAGS.SANCTUM_UI_V1 !== false;
        if (sanctumOn && root && root.SanctumMerchant && typeof root.SanctumMerchant.sync === 'function') {
            el.style.display = 'none';
            _lastSig = 'delegated';
            return root.SanctumMerchant.sync(frame);
        }
        if (sanctumOn && root && typeof root.__ensureSanctumUI === 'function' && !root._sanctumUiLoading) {
            root._sanctumUiLoading = true;
            root.__ensureSanctumUI().then(() => {
                root._sanctumUiLoading = false;
                if (root.SanctumMerchant && typeof root.SanctumMerchant.sync === 'function') root.SanctumMerchant.sync(frame);
            }).catch(() => { root._sanctumUiLoading = false; });
        }
        const parsed = parseEntries(frame);
        const sig = parsed.title + '|' + parsed.entries.map(e => e.key + ':' + e.label).join('|');
        if (_dismissedSig === sig) {
            el.style.display = 'none';
            return null;
        }
        if (parsed.entries.length === 0) {
            el.style.display = 'none';
            return null;
        }
        if (sig === _lastSig) return parsed;
        _lastSig = sig;
        el.style.display = 'flex';
        el.textContent = '';

        const head = document.createElement('div');
        head.className = 'w6-merchant-head';
        const h3 = document.createElement('h3');
        h3.className = 'w6-merchant-title';
        h3.textContent = parsed.title;
        const crtBtn = document.createElement('button');
        crtBtn.type = 'button';
        crtBtn.className = 'w6-merchant-crt-btn';
        crtBtn.textContent = 'Classic CRT [Tab]';
        crtBtn.title = 'Switch directly to Classic Terminal view';
        crtBtn.addEventListener('click', () => {
            _dismissedSig = sig;
            el.style.display = 'none';
            const app = root && (root.__app || root.app);
            if (app && typeof app.setForceTerminal === 'function') app.setForceTerminal(true);
            else if (app && typeof app.setTerminalVisible === 'function') app.setTerminalVisible(true);
        });
        head.appendChild(h3);
        head.appendChild(crtBtn);
        el.appendChild(head);

        const grid = document.createElement('div');
        grid.className = 'w6-merchant-grid';
        for (let i = 0; i < parsed.entries.length; i++) {
            const item = parsed.entries[i];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'w6-merchant-item';
            btn.textContent = `${item.key}) ${item.label}`;
            btn.addEventListener('click', () => {
                const app = root && (root.__app || root.app);
                const net = app && (app.network || app.net);
                if (net && typeof net.sendKey === 'function') net.sendKey(item.key);
            });
            grid.appendChild(btn);
        }
        el.appendChild(grid);
        return parsed;
    }

    return { isEnabled, parseEntries, sync };
});
