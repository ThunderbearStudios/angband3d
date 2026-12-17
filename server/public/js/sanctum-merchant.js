/**
 * sanctum-merchant.js — In-3D Obsidian & Brass Store / Home Sanctum
 *
 * Parses classic C store/home terminal frames across all 9 realms without altering
 * engine authority: every Buy/Sell/Take/Drop action sends canonical key specs via
 * network.sendKey() and lets the classic terminal remain 100% switchable via Tab/Alt+T.
 * Zero innerHTML (CWE-79 clean) and zero emoji (UI-DARK-01 compliant).
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.SanctumMerchant = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const SVGS = Object.freeze({
        scale: ['M12 3v18', 'M5 8h14', 'M3 14l2-6 2 6a2.2 2.2 0 0 1-4 0z', 'M17 14l2-6 2 6a2.2 2.2 0 0 1-4 0z'],
        crt: ['M3 4h18v12H3z', 'M8 20h8', 'M12 16v4'],
        close: ['M6 6l12 12', 'M18 6L6 18']
    });

    const _state = {
        open: false,
        search: '',
        frame: null,
        parsed: null
    };
    let _rootEl = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function clearEl(node) {
        while (node && node.firstChild) node.removeChild(node.firstChild);
    }

    function svgEl(iconKey, size) {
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
        const paths = SVGS[iconKey] || SVGS.scale;
        for (let i = 0; i < paths.length; i++) {
            const p = document.createElementNS(SVG_NS, 'path');
            p.setAttribute('d', paths[i]);
            svg.appendChild(p);
        }
        return svg;
    }

    function getApp() { return (root && root.__app) || {}; }
    function getItemSheet() { return (root && root.ItemSheet) || null; }

    function sendKey(spec) {
        const app = getApp();
        if (app.network && typeof app.network.sendKey === 'function') {
            app.network.sendKey(spec);
            return true;
        }
        return false;
    }

    function extractTermLines(frame) {
        if (!frame) return [];
        if (frame.term && Array.isArray(frame.term.rows)) {
            return frame.term.rows.map((r) => String((r && r.g) || ''));
        }
        if (Array.isArray(frame.termLines)) {
            return frame.termLines.map((l) => (typeof l === 'string' ? l : (l && l.text) || ''));
        }
        if (Array.isArray(frame.term)) {
            return frame.term.map((row) => {
                if (typeof row === 'string') return row;
                if (Array.isArray(row)) return row.map((cell) => (typeof cell === 'string' ? cell : (cell && (cell.c || cell.ch)) || ' ')).join('');
                return (row && row.text) || '';
            });
        }
        return [];
    }

    function parseStoreFrame(frame) {
        const lines = extractTermLines(frame).map((s) => String(s || '').replace(/\s+$/, ''));
        const top = (lines[0] || '').trim();
        const top2 = (lines[1] || '').trim();
        const headerLine = top || top2 || 'Merchant Sanctum';
        const isHome = /\b(home|stash|vault|quarters)\b/i.test(headerLine);

        let keeperName = '';
        let storeName = headerLine;
        const parenMatch = headerLine.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
        if (parenMatch) {
            storeName = parenMatch[1].trim();
            keeperName = parenMatch[2].trim();
        }
        const purseMatch = lines.slice(0, 4).join(' ').match(/Purse:\s*(\d+)/i);
        const pGold = (frame && frame.player && (frame.player.au ?? frame.player.gold)) ?? 0;
        const gold = purseMatch ? Number(purseMatch[1]) : Number(pGold || 0);

        const wares = [];
        for (let r = 2; r < Math.min(lines.length, 21); r++) {
            const ln = lines[r];
            const m = ln.match(/^\s*([a-zA-Z])\)\s+(.+?)\s+(?:(\d+(?:\.\d+)?)\s*lb[s]?\s+)?(\d+|free)?\s*$/i);
            if (m) {
                const rawName = m[2].trim();
                const priceNum = m[4] && /^\d+$/.test(m[4]) ? Number(m[4]) : 0;
                wares.push({
                    key: m[1],
                    name: rawName,
                    weight: m[3] ? Number(m[3]) : null,
                    price: priceNum,
                    priceStr: isHome ? 'Stored' : (m[4] ? `${m[4]} Au` : '')
                });
                continue;
            }
            const mAlt = ln.match(/^\s*([a-zA-Z])[).]\s+(.+?)\s+(\d+)\s*(?:Au|gp|z)?\s*$/i);
            if (mAlt && r >= 3) {
                wares.push({
                    key: mAlt[1],
                    name: mAlt[2].trim(),
                    weight: null,
                    price: Number(mAlt[3]),
                    priceStr: isHome ? 'Stored' : `${mAlt[3]} Au`
                });
            }
        }

        const tail = lines.slice(18).join(' ').trim();
        const scanPrompt = lines.find((ln, idx) => idx !== 1 && !/^\s*[a-zA-Z][).]\s/.test(ln) && /[?:]|Quantity|which item|\b(?:Buy|Sell|Drop|Get)\b|-more-|\[y\/n\]|\(y\/n\)/i.test(ln)) || '';
        const promptLine = (lines[0] && /[?:]|Quantity|which item|Buy|Sell|Drop|Get/i.test(lines[0]))
            ? lines[0]
            : ((lines[21] || lines[22] || lines[23] || '').trim() || tail || scanPrompt.trim());

        let subPrompt = 'browse';
        if (/Quantity|How many/i.test(promptLine)) subPrompt = 'quantity';
        else if (/\[y\/n\]|\(y\/n\)|Accept|Buy .* for|Sell .* for/i.test(promptLine)) subPrompt = 'yesno';
        else if (/-more-|\(more\)/i.test(promptLine)) subPrompt = 'more';
        else if (/Buy which|Purchase which|Get which/i.test(promptLine)) subPrompt = 'buy';
        else if (/Sell which|Drop which/i.test(promptLine)) subPrompt = 'sell';
        else if (/Price|Offer|Haggle/i.test(promptLine)) subPrompt = 'haggle';

        return { storeName, keeperName, gold, isHome, wares, subPrompt, promptLine };
    }

    function ensureDom() {
        if (_rootEl && typeof document !== 'undefined' && document.body.contains(_rootEl)) return _rootEl;
        if (typeof document === 'undefined') return null;
        if (typeof root.__ensureSanctumUI === 'function') {
            try { root.__ensureSanctumUI(); } catch (_) {}
        }
        const existing = document.getElementById('yasd-sanctum-merchant');
        if (existing) existing.remove();

        const overlay = el('section', 'sanctum-merchant-root hidden');
        overlay.id = 'yasd-sanctum-merchant';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Merchant Sanctum');
        const shell = el('div', 'sm-shell');
        overlay.appendChild(shell);
        document.body.appendChild(overlay);
        _rootEl = overlay;
        return _rootEl;
    }

    function sendTwoStep(verbKey, itemKey) {
        if (!verbKey || !itemKey) return;
        sendKey(verbKey);
        setTimeout(() => sendKey(itemKey), 45);
    }

    function render() {
        if (!_state.open) return;
        const overlay = ensureDom();
        if (!overlay) return;
        const shell = overlay.querySelector('.sm-shell');
        clearEl(shell);

        const parsed = _state.parsed || parseStoreFrame(_state.frame);
        const frame = _state.frame || {};
        const player = frame.player || {};
        const pack = Array.isArray(player.inventory) ? player.inventory : (Array.isArray(player.inv) ? player.inv : []);
        const equip = Array.isArray(player.equipment) ? player.equipment : (Array.isArray(player.equip) ? player.equip : []);
        const is = getItemSheet();

        const header = el('header', 'sanctum-header');
        const brand = el('div', 'sanctum-brand');
        const crest = el('div', 'sanctum-crest');
        crest.appendChild(svgEl('scale', 18));
        const titles = el('div');
        titles.appendChild(el('div', 'sanctum-hero-name', parsed.storeName));
        titles.appendChild(el('div', 'sanctum-hero-sub', parsed.keeperName || (parsed.isHome ? 'Personal Stash & Vault' : 'Town Merchant')));
        brand.append(crest, titles);

        const actions = el('div', 'sanctum-header-actions');
        actions.appendChild(el('div', 'sanctum-gold-pill', `${parsed.gold} Au`));

        const crtBtn = el('button', 'sanctum-btn-crt');
        crtBtn.id = 'sm-btn-crt';
        crtBtn.type = 'button';
        crtBtn.appendChild(svgEl('crt', 14));
        crtBtn.appendChild(el('span', null, 'Classic CRT'));
        crtBtn.appendChild(el('kbd', null, 'Tab'));
        crtBtn.addEventListener('click', () => switchToClassicCrt());

        const leaveBtn = el('button', 'sanctum-btn-close');
        leaveBtn.type = 'button';
        leaveBtn.appendChild(svgEl('close', 14));
        leaveBtn.appendChild(el('span', null, 'Leave [Esc]'));
        leaveBtn.addEventListener('click', () => sendKey('escape'));

        actions.append(crtBtn, leaveBtn);
        header.append(brand, actions);
        shell.appendChild(header);

        const cols = el('div', 'sm-columns');

        // Left Pane: Store / Home Stock
        const stockPane = el('div', 'sm-pane');
        const stockHead = el('div', 'sm-pane-head');
        stockHead.appendChild(el('span', null, parsed.isHome ? `Home Vault (${parsed.wares.length})` : `Merchant Stock (${parsed.wares.length})`));
        const filterIn = el('input', 'sanctum-search');
        filterIn.type = 'search';
        filterIn.placeholder = 'Filter wares...';
        filterIn.value = _state.search;
        filterIn.addEventListener('input', (e) => {
            _state.search = e.target.value || '';
            render();
        });
        stockHead.appendChild(filterIn);
        stockPane.appendChild(stockHead);

        const q = _state.search.trim().toLowerCase();
        const stockList = el('div', 'sanctum-item-list');
        const visibleWares = parsed.wares.filter((w) => !q || w.name.toLowerCase().includes(q));
        if (visibleWares.length === 0) {
            stockList.appendChild(el('div', 'sanctum-empty', parsed.isHome ? 'Your home stash is empty.' : 'No wares match your filter.'));
        } else {
            for (let i = 0; i < visibleWares.length; i++) {
                const w = visibleWares[i];
                const affordable = parsed.isHome || w.price <= parsed.gold;
                const row = el('div', `sm-ware-row${affordable ? '' : ' unaffordable'}`);
                row.appendChild(el('kbd', 'sanctum-kbd', w.key));
                row.appendChild(el('span', 'sanctum-item-name', w.name));
                if (is && typeof is.compareWithEquipped === 'function') {
                    const cmp = is.compareWithEquipped(w, equip);
                    if (cmp && cmp.summary) {
                        const badge = el('span', 'sanctum-cmp', cmp.summary);
                        if (cmp.isBetter === true) badge.classList.add('up');
                        else if (cmp.isBetter === false) badge.classList.add('dn');
                        row.appendChild(badge);
                    }
                }
                if (w.priceStr) row.appendChild(el('span', 'sm-price', w.priceStr));
                const acts = el('div', 'sm-row-acts');
                const buyBtn = el('button', 'sm-act-btn primary', parsed.isHome ? 'Take' : 'Buy');
                buyBtn.type = 'button';
                buyBtn.addEventListener('click', () => {
                    if (parsed.subPrompt === 'buy') sendKey(w.key);
                    else sendTwoStep('p', w.key);
                });
                const examBtn = el('button', 'sm-act-btn', 'Inspect');
                examBtn.type = 'button';
                examBtn.addEventListener('click', () => sendTwoStep('x', w.key));
                acts.append(buyBtn, examBtn);
                row.appendChild(acts);
                stockList.appendChild(row);
            }
        }
        stockPane.appendChild(stockList);

        // Right Pane: Hero Pack
        const packPane = el('div', 'sm-pane');
        const packHead = el('div', 'sm-pane-head');
        packHead.appendChild(el('span', null, `Your Pack (${pack.length})`));
        packHead.appendChild(el('span', 'sanctum-hero-sub', parsed.isHome ? 'Drop items to store' : 'Select item to sell'));
        packPane.appendChild(packHead);

        const packList = el('div', 'sanctum-item-list');
        if (pack.length === 0) {
            packList.appendChild(el('div', 'sanctum-empty', 'Your pack is empty.'));
        } else {
            for (let i = 0; i < pack.length; i++) {
                const it = pack[i];
                const itemKey = String(it.key || String.fromCharCode(97 + (i % 26)));
                const row = el('div', 'sm-ware-row');
                row.appendChild(el('kbd', 'sanctum-kbd', itemKey));
                row.appendChild(el('span', 'sanctum-item-name', String(it.name || it.desc || 'Item')));
                const acts = el('div', 'sm-row-acts');
                const sellBtn = el('button', 'sm-act-btn', parsed.isHome ? 'Store' : 'Sell');
                sellBtn.type = 'button';
                sellBtn.addEventListener('click', () => {
                    if (parsed.subPrompt === 'sell') sendKey(itemKey);
                    else sendTwoStep('s', itemKey);
                });
                acts.appendChild(sellBtn);
                row.appendChild(acts);
                packList.appendChild(row);
            }
        }
        packPane.appendChild(packList);

        cols.append(stockPane, packPane);
        shell.appendChild(cols);

        // Footer Prompt Bar
        const footer = el('footer', 'sm-footer');
        footer.appendChild(el('div', 'sm-prompt-txt', parsed.promptLine || 'Select an item to trade or press Esc to return to the street.'));
        const pBtns = el('div', 'sm-prompt-btns');
        const quickActions = parsed.subPrompt === 'yesno'
            ? [{ lbl: 'Accept [y]', k: 'y', prim: true }, { lbl: 'Decline [n]', k: 'n' }]
            : parsed.subPrompt === 'quantity'
                ? [{ lbl: 'Confirm [Enter]', k: 'enter', prim: true }, { lbl: 'One [1]', k: '1' }, { lbl: 'Max [*]', k: '*' }, { lbl: 'Cancel [Esc]', k: 'escape' }]
                : parsed.subPrompt === 'more'
                    ? [{ lbl: 'Continue [Space]', k: ' ', prim: true }]
                    : [
                        { lbl: parsed.isHome ? 'Get [g]' : 'Buy [p]', k: parsed.isHome ? 'g' : 'p', prim: true },
                        { lbl: parsed.isHome ? 'Drop [d]' : 'Sell [s]', k: parsed.isHome ? 'd' : 's' },
                        { lbl: 'Inspect [x]', k: 'x' },
                        { lbl: 'Exit [Esc]', k: 'escape' }
                    ];
        for (let i = 0; i < quickActions.length; i++) {
            const qa = quickActions[i];
            const b = el('button', `sm-act-btn${qa.prim ? ' primary' : ''}`, qa.lbl);
            b.type = 'button';
            b.addEventListener('click', () => sendKey(qa.k));
            pBtns.appendChild(b);
        }
        footer.appendChild(pBtns);
        shell.appendChild(footer);
    }

    function sync(frame, _ctx) {
        if (!frame) { hide(); return false; }
        _state.open = true;
        _state.frame = frame;
        _state.parsed = parseStoreFrame(frame);
        const overlay = ensureDom();
        if (overlay) {
            overlay.classList.remove('hidden');
            render();
        }
        return true;
    }

    function hide() {
        _state.open = false;
        if (_rootEl) _rootEl.classList.add('hidden');
    }

    function switchToClassicCrt() {
        hide();
        const app = getApp();
        if (typeof app.setForceTerminal === 'function') app.setForceTerminal(true);
        else if (typeof app.toggleTerminalView === 'function') app.toggleTerminalView();
    }

    function handleKeyDown(e) {
        if (!_state.open || !e) return false;
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        if (active && active.tagName === 'INPUT') {
            if (e.key === 'Escape') { active.blur(); e.preventDefault(); return true; }
            return true;
        }
        if (e.key === 'Tab' || (e.altKey && (e.key === 't' || e.key === 'T'))) {
            e.preventDefault();
            switchToClassicCrt();
            return true;
        }
        if (e.key === 'Escape') { sendKey('escape'); e.preventDefault(); return true; }
        if (e.key === 'Enter') { sendKey('enter'); e.preventDefault(); return true; }
        if (e.key === ' ') { sendKey(' '); e.preventDefault(); return true; }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            sendKey(e.key);
            e.preventDefault();
            return true;
        }
        return false;
    }

    return Object.freeze({
        parseStoreFrame,
        sync,
        hide,
        isOpen: () => _state.open,
        handleKeyDown,
        switchToClassicCrt
    });
});
