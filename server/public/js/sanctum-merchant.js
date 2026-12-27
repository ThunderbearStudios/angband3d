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
        qty: 1,
        frame: null,
        parsed: null,
        pendingTx: null,
        lastShopMeta: null
    };
    let _rootEl = null;
    let _refs = null;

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

    function decodeText(raw) {
        if (!raw) return '';
        const app = getApp();
        if (typeof app.decodeHengbandText === 'function') return app.decodeHengbandText(raw);
        return String(raw);
    }

    function validSingleKey(raw) {
        if (typeof raw !== 'string') return '';
        const t = raw.trim();
        return t.length === 1 ? t : '';
    }

    function extractTermLines(frame) {
        if (!frame) return [];
        if (frame.term && Array.isArray(frame.term.rows)) {
            return frame.term.rows.map((r) => decodeText((r && r.g) || ''));
        }
        if (Array.isArray(frame.termLines)) {
            return frame.termLines.map((l) => decodeText(typeof l === 'string' ? l : (l && l.text) || ''));
        }
        if (Array.isArray(frame.term)) {
            return frame.term.map((row) => {
                if (typeof row === 'string') return decodeText(row);
                if (Array.isArray(row)) return decodeText(row.map((cell) => (typeof cell === 'string' ? cell : (cell && (cell.c || cell.ch)) || ' ')).join(''));
                return decodeText((row && row.text) || '');
            });
        }
        return [];
    }

    function parseStoreFrame(frame) {
        const lines = extractTermLines(frame).map((s) => String(s || '').replace(/\s+$/, ''));
        const pGold = (frame && frame.player && (frame.player.au ?? frame.player.gold)) ?? 0;
        const isColHeader = (ln) => /^(?:item\s+description|(?:store|home)\s+inventory)\s+.*?(?:weight|price)/i.test(ln) || /^(?:商品名|アイテム(?:名|の説明)|(?:重量|価格|\s)*(?:店|持ち物))/i.test(ln);
        const pressAnyKeyRe = /^\s*[-(\[]*\s*(?:press any key(?:\s+to\s+continue)?|hit any key|any key to continue|何かキーを押して(?:下さい|ください)?)[.\s\)\]-]*$/i;
        const pressAnyKeyIdx = lines.findIndex((ln, idx) => idx > 0 && idx < 22 && pressAnyKeyRe.test(ln));
        const hasColHeader = lines.slice(0, 8).some((ln) => isColHeader(ln.trim()));
        const overlayVal = Number(frame && frame.ui && frame.ui.overlay) || 0;
        const uiPromptText = (frame && frame.ui && frame.ui.prompt && typeof frame.ui.prompt.text === 'string') ? frame.ui.prompt.text.trim() : '';
        const isItemSelectPrompt = /(?:Buy|Purchase|Get|Sell|Drop|Give|Examine)\s+which\b|which item (?:do you want to|are you interested in)|何を買いますか|どのアイテムを買|何を売りますか|どのアイテムを売|どれを調べますか|どれを/i.test(`${lines[0] || ''} ${uiPromptText}`);
        const isItemCommandMenu = lines.slice(0, 4).some((ln) => /(?:^|\s|\))Command\s+for\b|に対するコマンド/i.test(ln));
        if (isItemCommandMenu) {
            const meta = _state.lastShopMeta || {};
            const cmdHeader = lines.slice(0, 4).find((ln) => /(?:^|\s|\))Command\s+for\b|に対するコマンド/i.test(ln)) || 'Item Command';
            const cmdOptions = [];
            for (let r = 1; r < Math.min(lines.length, 16); r++) {
                const cm = lines[r].match(/^\s*([a-zA-Z])\s*[).:\-]?\s+(.+?)\s*$/);
                if (cm && cm[2].trim().length >= 2 && cm[2].trim().length <= 40) {
                    cmdOptions.push({ key: cm[1], label: cm[2].trim() });
                }
            }
            return {
                storeName: meta.storeName || 'Merchant Sanctum',
                keeperName: meta.keeperName || 'Merchant Sanctum',
                gold: Number.isFinite(meta.gold) ? meta.gold : Number(pGold || 0),
                isHome: Boolean(meta.isHome),
                wares: [],
                cmdOptions,
                subPrompt: 'item_command',
                promptLine: cmdHeader.trim(),
                inspectLines: []
            };
        }
        const isExamineOverlay = Boolean((pressAnyKeyIdx >= 1 && !hasColHeader) || (overlayVal >= 3 && !hasColHeader && !isItemSelectPrompt));
        if (isExamineOverlay) {
            const endBound = pressAnyKeyIdx >= 1 ? pressAnyKeyIdx : Math.min(lines.length, 18);
            const inspectLines = lines.slice(0, endBound)
                .map((s) => s.trim())
                .filter((s) => s && !/^Press '\?' for help\./i.test(s) && !isColHeader(s));
            const meta = _state.lastShopMeta || {};
            return {
                storeName: meta.storeName || 'Item Inspection',
                keeperName: meta.keeperName || 'Merchant Sanctum',
                gold: Number.isFinite(meta.gold) ? meta.gold : Number(pGold || 0),
                isHome: Boolean(meta.isHome),
                wares: [],
                subPrompt: 'more',
                promptLine: (pressAnyKeyIdx >= 0 && lines[pressAnyKeyIdx].trim()) || 'Press Space, Enter, or Esc to continue.',
                inspectLines
            };
        }

        const r0 = (lines[0] || '').trim();
        const r1 = (lines[1] || '').trim();
        const r2 = (lines[2] || '').trim();
        const r3 = (lines[3] || '').trim();
        const candidates = [r1, r0, r2, r3].filter((ln) => ln && !isColHeader(ln) && !/^(?:that command|you\s|cannot\s|illegal\s|nothing\s|please\s|invalid\s)/i.test(ln));
        const storeHdrRe = /\b(?:store|shop|armoury|weaponsmith|weapon\s*smith|temple|alchemy|magic|bookstore|black market|inn|guild|forge|home|museum|stash|vault|quarters)\b|雑貨屋|万屋|防具屋|武器屋|寺院|錬金術の店|魔術師の店|書店|宿屋|闘技場|ギルド|古城|ブラック・マーケット|我が家|博物館/i;
        const matchedHdr = candidates.find((ln) => storeHdrRe.test(ln));
        const cachedMeta = _state.lastShopMeta || {};
        let headerLine = matchedHdr || cachedMeta.storeName || candidates[0] || 'Merchant Sanctum';

        const allHead = [r0, r1, r2, r3, lines[4] || '', lines[5] || ''].join(' ');
        const isHome = Boolean((!matchedHdr && cachedMeta.isHome) || /\b(home|stash|vault|quarters|museum)\b|我が家|博物館/i.test(`${headerLine} ${allHead}`));

        let keeperName = (!matchedHdr && cachedMeta.keeperName) ? cachedMeta.keeperName : '';
        let storeName = headerLine;
        const twoColMatch = headerLine.match(/^(.+?)\s{2,}(.+)$/);
        if (twoColMatch) {
            const left = twoColMatch[1].trim();
            const right = twoColMatch[2].trim();
            if (storeHdrRe.test(right) && !storeHdrRe.test(left)) {
                keeperName = left;
                storeName = right;
            } else if (storeHdrRe.test(left)) {
                storeName = left;
                keeperName = right;
            } else {
                storeName = right;
                keeperName = left;
            }
        } else {
            const parenMatch = headerLine.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
            if (parenMatch) {
                storeName = parenMatch[1].trim();
                keeperName = parenMatch[2].trim();
            }
        }
        const purseMatch = allHead.match(/(?:Purse|Gold Remaining|所持金)\s*[:：]\s*(\d+)/i);
        const tailAll = lines.slice(18).join(' ');
        const tailPurse = tailAll.match(/(?:Purse|Gold Remaining|所持金)\s*[:：]\s*(\d+)/i);
        const gold = purseMatch ? Number(purseMatch[1]) : (tailPurse ? Number(tailPurse[1]) : Number(pGold || 0));

        const wares = [];
        for (let r = 2; r < Math.min(lines.length, 23); r++) {
            const ln = lines[r];
            const m = ln.match(/^\s*([a-zA-Z])\)\s+(.+?)(?:\s+(\d+\.\d+|\d+\s*(?:lb[s]?|kg))(?:\s*(?:lb[s]?|kg))?)?(?:\s+(\d+|free)(?:\s*(?:avg|ea|each))?)?\s*$/i);
            if (m) {
                const rawName = m[2].trim().replace(/^[,!~\\(\[\]=?\-\/|"']\s+/, '');
                const isAvgPrice = Boolean(m[4] && /\bavg\b/i.test(ln.slice(Math.max(0, ln.length - 16))));
                const priceNum = m[4] && /^\d+$/.test(m[4]) ? Number(m[4]) : 0;
                const weightStr = m[3] ? m[3].trim() : '';
                const weightVal = weightStr ? parseFloat(weightStr) : 0;
                wares.push({
                    key: m[1],
                    weight: Number.isFinite(weightVal) ? weightVal : 0,
                    name: rawName,
                    weight: m[3] ? Number(m[3]) : null,
                    price: priceNum,
                    priceStr: isHome ? 'Stored' : (m[4] ? `${m[4]} Au${isAvgPrice ? ' avg' : ''}` : '')
                });
                continue;
            }
            const mAlt = ln.match(/^\s*([a-zA-Z])[).]\s+(.+?)\s+(\d+)\s*(?:Au|gp|z|G)?(?:\s*(?:avg|ea|each))?\s*$/i);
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

        const hasUiMore = Boolean(frame && frame.ui && frame.ui.more);
        const row0More = /-more-|\(more\)|-続く-/i.test(lines[0] || '');
        const tail = lines.slice(18).join(' ').trim();
        const scanPrompt = lines.find((ln, idx) => idx !== 1 && !isColHeader(ln) && !/^\s*[a-zA-Z][).]\s/.test(ln) && /[?:？：]|Quantity|How many|which item|\b(?:Buy|Sell|Drop|Get)\b|どれを|-more-|\[y\/n\]|\(y\/n\)/i.test(ln)) || '';
        const promptLine = (row0More && lines[0])
            ? lines[0]
            : ((hasUiMore && (lines[0] || uiPromptText))
                ? (lines[0] || uiPromptText)
                : ((uiPromptText && !isColHeader(uiPromptText))
                    ? uiPromptText
                    : ((lines[0] && /[?:？：]|Quantity|How many|which item|Buy|Sell|Drop|Get|どれを/i.test(lines[0]))
                        ? lines[0]
                        : ((lines[22] || lines[21] || lines[23] || '').trim() || tail || scanPrompt.trim()))));

        let subPrompt = 'browse';
        if (hasUiMore || row0More) subPrompt = 'more';
        else if (/Quantity|How many|いくつ/i.test(promptLine)) subPrompt = 'quantity';
        else if (/Buy which|Purchase which|Get which|which item.*?(?:purchase|buy|take|get)|interested in buying|どれを買い|どのアイテムを買|何を買|どれを取り/i.test(promptLine)) subPrompt = 'buy';
        else if (/Sell which|Drop which|Give which|which item.*?(?:sell|drop|give)|どのアイテムを売|何を売|どれを売り|どれを置き|どれを落と/i.test(promptLine)) subPrompt = 'sell';
        else if (/Examine which|which item.*?(?:examine|inspect)|どのアイテムを調べ|どれを調/i.test(promptLine)) subPrompt = 'inspect';
        else if (/\[y\/n\]|\(y\/n\)|\[ESC,\s*any other key|Accept|Buy .* for|Buy .*\?|Sell .* for|Sell .*\?|Give .*\?|よろしいですか/i.test(promptLine)) subPrompt = 'yesno';
        else if (/-more-|\(more\)|-続く-/i.test(promptLine) || pressAnyKeyIdx >= 0) subPrompt = 'more';
        else if (/Price|Offer|Haggle|いくら|値切/i.test(promptLine)) subPrompt = 'haggle';

        const inspectLines = (wares.length === 0 && !hasColHeader && subPrompt === 'more')
            ? lines.slice(0, 18).map((s) => s.trim()).filter((s) => s && !isColHeader(s) && !/^Press '\?' for help\./i.test(s) && !pressAnyKeyRe.test(s))
            : [];

        return { storeName, keeperName, gold, isHome, wares, subPrompt, promptLine, inspectLines, hasColHeader };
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

        const header = el('header', 'sanctum-header');
        const brand = el('div', 'sanctum-brand');
        const crest = el('div', 'sanctum-crest');
        crest.appendChild(svgEl('scale', 18));
        const titles = el('div');
        const titleEl = el('div', 'sanctum-hero-name', 'Merchant Sanctum');
        const subEl = el('div', 'sanctum-hero-sub', 'Town Merchant');
        titles.append(titleEl, subEl);
        brand.append(crest, titles);

        const actions = el('div', 'sanctum-header-actions');
        const goldPill = el('div', 'sanctum-gold-pill', '0 Au');

        const qtyWrap = el('div', 'sm-qty-stepper');
        const qtyDec = el('button', 'sanctum-mini-btn', '-');
        qtyDec.type = 'button';
        qtyDec.addEventListener('click', () => { _state.qty = Math.max(1, _state.qty - 1); qtyVal.textContent = `x${_state.qty}`; });
        const qtyVal = el('span', 'sm-qty-val', 'x1');
        const qtyInc = el('button', 'sanctum-mini-btn', '+');
        qtyInc.type = 'button';
        qtyInc.addEventListener('click', () => { _state.qty = Math.min(99, _state.qty + 1); qtyVal.textContent = `x${_state.qty}`; });
        qtyWrap.append(qtyDec, qtyVal, qtyInc);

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
        leaveBtn.addEventListener('click', () => {
            if (_state.parsed && _state.parsed.subPrompt === 'more') { sendKey(' '); sendKey('escape'); }
            else sendKey('escape');
        });

        actions.append(qtyWrap, goldPill, crtBtn, leaveBtn);
        header.append(brand, actions);

        const cols = el('div', 'sm-columns');
        const stockPane = el('div', 'sm-pane');
        const stockHead = el('div', 'sm-pane-head');
        const stockTitle = el('span', null, 'Merchant Stock (0)');
        const filterIn = el('input', 'sanctum-search');
        filterIn.id = 'sm-filter-input';
        filterIn.type = 'search';
        filterIn.placeholder = 'Filter wares...';
        filterIn.addEventListener('input', (e) => { _state.search = e.target.value || ''; render(); });
        stockHead.append(stockTitle, filterIn);
        const stockList = el('div', 'sanctum-item-list');
        stockPane.append(stockHead, stockList);

        const packPane = el('div', 'sm-pane');
        const packHead = el('div', 'sm-pane-head');
        const packTitle = el('span', null, 'Your Pack (0)');
        const packHint = el('span', 'sanctum-hero-sub', 'Select item to sell');
        packHead.append(packTitle, packHint);
        const packList = el('div', 'sanctum-item-list');
        packPane.append(packHead, packList);

        cols.append(stockPane, packPane);
        const footer = el('footer', 'sm-footer');
        const promptTxt = el('div', 'sm-prompt-txt', '');
        const pBtns = el('div', 'sm-prompt-btns');
        footer.append(promptTxt, pBtns);

        shell.append(header, cols, footer);
        overlay.appendChild(shell);
        document.body.appendChild(overlay);
        _rootEl = overlay;
        _refs = { titleEl, subEl, goldPill, qtyVal, cols, stockTitle, filterIn, stockList, packTitle, packHint, packList, promptTxt, pBtns };
        return _rootEl;
    }

    function startStoreTx(verbKey, itemKey, directPromptMatch) {
        if (!verbKey || !itemKey) return;
        const qty = Math.max(1, _state.qty || 1);
        if (directPromptMatch) {
            _state.pendingTx = verbKey === 'x' ? null : { step: 'await_qty', verb: verbKey, itemKey, qty, ts: Date.now() };
            sendKey(itemKey);
            return;
        }
        _state.pendingTx = { step: 'await_prompt', verb: verbKey, itemKey, qty, ts: Date.now() };
        sendKey(verbKey);
    }

    function advancePendingTx(parsed) {
        const tx = _state.pendingTx;
        if (!tx) return;
        if (Date.now() - tx.ts > 4500) { _state.pendingTx = null; return; }
        if (tx.step === 'await_prompt') {
            if (parsed.subPrompt === 'buy' || parsed.subPrompt === 'sell' || parsed.subPrompt === 'inspect' || /which item|どれを/i.test(parsed.promptLine || '')) {
                if (tx.verb === 'x' || parsed.subPrompt === 'inspect') {
                    _state.pendingTx = null;
                } else {
                    tx.step = 'await_qty';
                    tx.ts = Date.now();
                }
                sendKey(tx.itemKey);
            }
        } else if (tx.step === 'await_qty') {
            if (parsed.subPrompt === 'quantity') {
                tx.step = 'await_confirm';
                tx.ts = Date.now();
                if (tx.qty > 1) {
                    const qStr = String(tx.qty);
                    for (let i = 0; i < qStr.length; i++) sendKey(qStr[i]);
                }
                sendKey('enter');
            } else if (parsed.subPrompt === 'yesno') {
                tx.step = 'await_confirm';
                tx.ts = Date.now();
                sendKey('y');
            } else if (parsed.subPrompt === 'more') {
                tx.ts = Date.now();
                sendKey(' ');
            } else if (parsed.subPrompt === 'haggle') {
                _state.pendingTx = null;
            } else if (parsed.subPrompt === 'item_command') {
                if (!tx.cmdSent) {
                    tx.cmdSent = true;
                    tx.step = 'await_qty';
                    tx.ts = Date.now();
                    const isSellTx = tx.verb === 's' || tx.verb === 'd' || tx.verb === 'sell' || tx.verb === 'drop';
                    const optRe = isSellTx ? /^(?:sell|drop|leave|give|売|置)/i : /^(?:buy|purchase|get|take|買|取)/i;
                    const opt = (parsed.cmdOptions || []).find((o) => optRe.test(o.label)) || { key: tx.verb || 'p' };
                    sendKey(opt.key || tx.verb || 'p');
                }
            } else if ((parsed.subPrompt === 'sell' || parsed.subPrompt === 'buy') && (Date.now() - tx.ts) > 500) {
                _state.pendingTx = null;
                sendKey('escape');
            } else if (parsed.subPrompt === 'browse') {
                _state.pendingTx = null;
            }
        } else if (tx.step === 'await_confirm') {
            if (parsed.subPrompt === 'yesno') {
                tx.step = 'await_post_more';
                tx.ts = Date.now();
                sendKey('y');
            } else if (parsed.subPrompt === 'haggle') {
                _state.pendingTx = null;
            } else if (parsed.subPrompt === 'quantity') {
                tx.ts = Date.now();
                sendKey('enter');
            } else if (parsed.subPrompt === 'item_command') {
                if (!tx.cmdSent) {
                    tx.cmdSent = true;
                    tx.ts = Date.now();
                    const isSellTx = tx.verb === 's' || tx.verb === 'd' || tx.verb === 'sell' || tx.verb === 'drop';
                    const optRe = isSellTx ? /^(?:sell|drop|leave|give|売|置)/i : /^(?:buy|purchase|get|take|買|取)/i;
                    const opt = (parsed.cmdOptions || []).find((o) => optRe.test(o.label)) || { key: tx.verb || 'p' };
                    sendKey(opt.key || tx.verb || 'p');
                }
            } else if (parsed.subPrompt === 'more' && (!parsed.inspectLines || parsed.inspectLines.length === 0)) {
                tx.step = 'await_post_more';
                tx.ts = Date.now();
                sendKey(' ');
            } else if (parsed.subPrompt === 'browse') {
                _state.pendingTx = null;
            }
        } else if (tx.step === 'await_post_more') {
            if (parsed.subPrompt === 'more' && (!parsed.inspectLines || parsed.inspectLines.length === 0)) {
                tx.ts = Date.now();
                sendKey(' ');
            } else if (parsed.subPrompt === 'browse') {
                _state.pendingTx = null;
            }
        }
    }

    function render() {
        if (!_state.open) return;
        const overlay = ensureDom();
        if (!overlay || !_refs) return;

        const parsed = _state.parsed || parseStoreFrame(_state.frame);
        const frame = _state.frame || {};
        const player = frame.player || {};
        const pack = Array.isArray(player.inventory) ? player.inventory : (Array.isArray(player.inv) ? player.inv : []);
        const equip = Array.isArray(player.equipment) ? player.equipment : (Array.isArray(player.equip) ? player.equip : []);
        const is = getItemSheet();

        const renderSig = [
            parsed.storeName, parsed.keeperName, parsed.gold, parsed.isHome ? 1 : 0,
            parsed.subPrompt || '', parsed.promptLine || '', _state.search, _state.qty,
            (parsed.inspectLines || []).join('\n'),
            (parsed.cmdOptions || []).map((o) => `${o.key}:${o.label}`).join(','),
            parsed.wares.map((w) => `${w.key}:${w.name}:${w.priceStr || ''}`).join('|'),
            pack.map((it) => `${it && (it.letter || it.key || '')}:${it && (it.name || it.desc || '')}`).join('|'),
            equip.map((it) => `${it && (it.slot || it.slot_name || '')}:${it && (it.name || it.desc || '')}`).join('|')
        ].join('~');
        if (_state.lastRenderSig === renderSig) return;
        _state.lastRenderSig = renderSig;

        _refs.titleEl.textContent = parsed.storeName;
        _refs.subEl.textContent = parsed.keeperName || (parsed.isHome ? 'Personal Stash & Vault' : 'Town Merchant');
        _refs.goldPill.textContent = `${parsed.gold} Au`;
        _refs.qtyVal.textContent = `x${_state.qty}`;
        _refs.stockTitle.textContent = parsed.isHome ? `Home Vault (${parsed.wares.length})` : `Merchant Stock (${parsed.wares.length})`;
        if (_refs.filterIn.value !== _state.search) _refs.filterIn.value = _state.search;

        const q = _state.search.trim().toLowerCase();
        clearEl(_refs.stockList);
        const visibleWares = parsed.wares.filter((w) => !q || w.name.toLowerCase().includes(q));
        const buyVerbKey = parsed.isHome ? 'g' : 'p';
        const isInspecting = Boolean(parsed.inspectLines && parsed.inspectLines.length > 0 && parsed.subPrompt !== 'sell');
        if (_refs.cols && _refs.cols.classList) {
            if (isInspecting) _refs.cols.classList.add('is-inspecting');
            else _refs.cols.classList.remove('is-inspecting');
        }
        if (_refs.filterIn && _refs.filterIn.style) _refs.filterIn.style.display = isInspecting ? 'none' : '';
        if (isInspecting) {
            _refs.stockTitle.textContent = 'Item Inspection';
            const box = el('div', 'sanctum-card sm-inspect-card');
            box.appendChild(el('div', 'sm-inspect-badge', 'Item Details'));
            box.appendChild(el('h3', 'sanctum-insp-title', parsed.inspectLines[0]));
            for (let i = 1; i < parsed.inspectLines.length; i++) {
                box.appendChild(el('div', 'sm-inspect-line', parsed.inspectLines[i]));
            }
            const inspActs = el('div', 'sm-inspect-actions');
            const backB = el('button', 'sm-act-btn primary', 'Continue [Space]');
            backB.type = 'button';
            backB.addEventListener('click', () => sendKey(' '));
            inspActs.appendChild(backB);
            box.appendChild(inspActs);
            _refs.stockList.appendChild(box);
        } else if (parsed.subPrompt === 'item_command') {
            _refs.stockTitle.textContent = 'Item Command';
            const box = el('div', 'sanctum-card sm-inspect-card');
            box.appendChild(el('div', 'sm-inspect-badge', 'Merchant Action'));
            box.appendChild(el('h3', 'sanctum-insp-title', parsed.promptLine || 'Select Command'));
            const cmdActs = el('div', 'sm-inspect-actions');
            const opts = Array.isArray(parsed.cmdOptions) && parsed.cmdOptions.length ? parsed.cmdOptions : [{ key: 'p', label: 'Buy [p]' }, { key: 'l', label: 'Examine [l]' }];
            for (let i = 0; i < opts.length; i++) {
                const opt = opts[i];
                const ob = el('button', `sm-act-btn${i === 0 ? ' primary' : ''}`, `${opt.label} [${opt.key}]`);
                ob.type = 'button';
                ob.addEventListener('click', () => sendKey(opt.key));
                cmdActs.appendChild(ob);
            }
            const backB = el('button', 'sm-act-btn', 'Back [Esc]');
            backB.type = 'button';
            backB.addEventListener('click', () => sendKey('escape'));
            cmdActs.appendChild(backB);
            box.appendChild(cmdActs);
            _refs.stockList.appendChild(box);
        } else if (visibleWares.length === 0) {
            const emptyMsg = parsed.subPrompt === 'sell'
                ? (parsed.isHome ? 'Select an item from Your Pack on the right to store (or press Esc to cancel).' : 'Select an item from Your Pack on the right to sell (or press Esc to cancel).')
                : (parsed.isHome && parsed.wares.length === 0 ? 'Your home stash is empty.' : (parsed.wares.length === 0 ? 'This merchant currently has no wares in stock.' : 'No wares match your filter.'));
            _refs.stockList.appendChild(el('div', 'sanctum-empty', emptyMsg));
        } else {
            for (let i = 0; i < visibleWares.length; i++) {
                const w = visibleWares[i];
                const affordable = parsed.isHome || w.price <= parsed.gold;
                const row = el('div', `sm-ware-row${affordable ? '' : ' unaffordable'}`);
                row.appendChild(el('kbd', 'sanctum-kbd', w.key));
                row.appendChild(el('span', 'sanctum-item-name', w.name));
                if (is && typeof is.compareWithEquipped === 'function') {
                    const cmp = is.compareWithEquipped(w, equip);
                    if (cmp && (cmp.summary || cmp.metric)) {
                        const txt = cmp.summary || `${cmp.delta > 0 ? '+' : ''}${cmp.delta} ${cmp.metric}`;
                        const badge = el('span', 'sanctum-cmp', txt);
                        if (cmp.isBetter === true || cmp.delta > 0) badge.classList.add('up');
                        else if (cmp.isBetter === false || cmp.delta < 0) badge.classList.add('dn');
                        row.appendChild(badge);
                    }
                }
                if (w.priceStr) {
                    const afterTxt = (!parsed.isHome && affordable && w.price > 0) ? ` (After: ${parsed.gold - w.price})` : '';
                    row.appendChild(el('span', 'sm-price', `${w.priceStr}${afterTxt}`));
                }
                const acts = el('div', 'sm-row-acts');
                const buyBtn = el('button', 'sm-act-btn primary', parsed.isHome ? 'Take' : 'Buy');
                buyBtn.type = 'button';
                if (!affordable) {
                    buyBtn.disabled = true;
                    buyBtn.setAttribute('aria-disabled', 'true');
                } else {
                    buyBtn.addEventListener('click', (ev) => {
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        startStoreTx(buyVerbKey, w.key, parsed.subPrompt === 'buy');
                    });
                }
                const examVerbKey = (String(_state.realm || '').toLowerCase() === 'angband') ? 'l' : 'x';
                const examBtn = el('button', 'sm-act-btn', 'Inspect');
                examBtn.type = 'button';
                examBtn.addEventListener('click', (ev) => {
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    startStoreTx(examVerbKey, w.key, parsed.subPrompt === 'inspect');
                });
                acts.append(buyBtn, examBtn);
                row.appendChild(acts);
                row.addEventListener('click', (e) => {
                    if (parsed.subPrompt === 'inspect') {
                        startStoreTx(examVerbKey, w.key, true);
                    } else if ((parsed.subPrompt === 'buy' || (e && e.ctrlKey)) && affordable) {
                        startStoreTx(buyVerbKey, w.key, parsed.subPrompt === 'buy');
                    }
                });
                _refs.stockList.appendChild(row);
            }
        }

        _refs.packTitle.textContent = `Your Pack (${pack.length})`;
        _refs.packHint.textContent = parsed.isHome ? 'Drop items to store' : 'Select item to sell';
        clearEl(_refs.packList);
        const sellVerbKey = parsed.isHome ? 'd' : 's';
        const packInteractive = parsed.subPrompt !== 'item_command' && parsed.subPrompt !== 'more';
        if (_refs.packList && _refs.packList.style) {
            _refs.packList.style.pointerEvents = packInteractive ? '' : 'none';
            _refs.packList.style.opacity = packInteractive ? '' : '0.6';
        }
        if (pack.length === 0) {
            _refs.packList.appendChild(el('div', 'sanctum-empty', 'Your pack is empty.'));
        } else {
            for (let i = 0; i < pack.length; i++) {
                const it = pack[i];
                const itemKey = validSingleKey(it && it.letter) || validSingleKey(it && it.key);
                const row = el('div', 'sm-ware-row');
                if (itemKey) row.appendChild(el('kbd', 'sanctum-kbd', itemKey));
                row.appendChild(el('span', 'sanctum-item-name', String(it.name || it.desc || 'Item')));
                const acts = el('div', 'sm-row-acts');
                const sellBtn = el('button', 'sm-act-btn', parsed.isHome ? 'Store' : 'Sell');
                sellBtn.type = 'button';
                if (!itemKey) {
                    sellBtn.disabled = true;
                    sellBtn.setAttribute('aria-disabled', 'true');
                } else {
                    sellBtn.addEventListener('click', (ev) => {
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        startStoreTx(sellVerbKey, itemKey, parsed.subPrompt === 'sell');
                    });
                }
                acts.appendChild(sellBtn);
                row.appendChild(acts);
                row.addEventListener('click', (e) => {
                    if (itemKey && (parsed.subPrompt === 'sell' || (e && e.ctrlKey))) {
                        startStoreTx(sellVerbKey, itemKey, parsed.subPrompt === 'sell');
                    }
                });
                _refs.packList.appendChild(row);
            }
        }

        _refs.promptTxt.textContent = isInspecting
            ? 'Press Space, Enter, or Esc to return to store wares.'
            : (parsed.promptLine || 'Select an item to trade or press Esc to return to the street.');
        clearEl(_refs.pBtns);
        const hasPaging = /page|previous|next|次の|前の|-\)/i.test(parsed.promptLine || '') || parsed.wares.length >= 12;
        const quickActions = isInspecting
            ? []
            : parsed.subPrompt === 'item_command'
                ? [{ lbl: 'Back [Esc]', k: 'escape', prim: true }]
                : parsed.subPrompt === 'yesno'
                ? [{ lbl: 'Accept [y]', k: 'y', prim: true }, { lbl: 'Decline [n]', k: 'n' }]
                : parsed.subPrompt === 'haggle'
                    ? [{ lbl: 'Confirm [Enter]', k: 'enter', prim: true }, { lbl: 'Cancel [Esc]', k: 'escape' }]
                    : parsed.subPrompt === 'quantity'
                    ? [{ lbl: 'Confirm [Enter]', k: 'enter', prim: true }, { lbl: 'One [1]', k: '1' }, { lbl: 'Max [*]', k: '*' }, { lbl: 'Cancel [Esc]', k: 'escape' }]
                    : parsed.subPrompt === 'more'
                        ? [{ lbl: 'Continue [Space]', k: ' ', prim: true }]
                        : (parsed.subPrompt === 'buy' || parsed.subPrompt === 'sell' || parsed.subPrompt === 'inspect')
                            ? [{ lbl: 'Cancel [Esc]', k: 'escape', prim: true }]
                            : [
                                { lbl: parsed.isHome ? 'Get [g]' : 'Buy [p]', k: buyVerbKey, prim: true },
                                { lbl: parsed.isHome ? 'Drop [d]' : 'Sell [s]', k: sellVerbKey },
                                ...(hasPaging ? [{ lbl: 'Prev [-]', k: '-' }, { lbl: 'Next [Space]', k: ' ' }] : []),
                                { lbl: `Inspect [${(String(_state.realm || '').toLowerCase() === 'angband') ? 'l' : 'x'}]`, k: (String(_state.realm || '').toLowerCase() === 'angband') ? 'l' : 'x' },
                                { lbl: 'Exit [Esc]', k: 'escape' }
                            ];
        for (let i = 0; i < quickActions.length; i++) {
            const qa = quickActions[i];
            const b = el('button', `sm-act-btn${qa.prim ? ' primary' : ''}`, qa.lbl);
            b.type = 'button';
            b.addEventListener('click', () => sendKey(qa.k));
            _refs.pBtns.appendChild(b);
        }
    }

    function sync(frame, _ctx) {
        const app = getApp();
        const isForced = Boolean(app && typeof app.isForceTerminal === 'function' && app.isForceTerminal());
        const r = String((frame && frame.realm) || '').toLowerCase();
        const isCEng = r === 'angband' || r === 'silq' || r === 'frogcomposband' || r === 'hengband';
        const hpMax = frame && frame.player ? Number(frame.player.hp_max ?? frame.player.max_hp ?? frame.player.maxHp ?? frame.player.mhp) : 0;
        const isDead = Boolean(frame && frame.player && (frame.player.dead || (frame.player.hp !== undefined && (isCEng ? frame.player.hp < 0 : frame.player.hp <= 0) && hpMax > 0)));
        if (!frame || isForced || isDead || (frame.phase && frame.phase !== 'play')) { hide(); return false; }
        _state.open = true;
        _state.frame = frame;
        _state.parsed = parseStoreFrame(frame);
        if (_state.parsed && (_state.parsed.wares.length > 0 || _state.parsed.hasColHeader)) {
            _state.lastShopMeta = {
                storeName: _state.parsed.storeName,
                keeperName: _state.parsed.keeperName,
                gold: _state.parsed.gold,
                isHome: _state.parsed.isHome
            };
        }
        advancePendingTx(_state.parsed);
        const overlay = ensureDom();
        if (overlay) {
            overlay.classList.remove('hidden');
            render();
        }
        return true;
    }

    function hide() {
        _state.open = false;
        _state.qty = 1;
        _state.pendingTx = null;
        _state.lastShopMeta = null;
        _state.lastRenderSig = '';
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
            if (e.key === 'Tab') { e.preventDefault(); switchToClassicCrt(); return true; }
            return true;
        }
        if (e.key === 'Tab' || (e.altKey && (e.key === 't' || e.key === 'T'))) {
            e.preventDefault();
            switchToClassicCrt();
            return true;
        }
        if (e.key === 'Escape') {
            if (_state.parsed && _state.parsed.subPrompt === 'more') sendKey(' ');
            else sendKey('escape');
            e.preventDefault();
            return true;
        }
        if (e.key === 'Enter') { sendKey('enter'); e.preventDefault(); return true; }
        if (e.key === ' ' || e.key === 'PageDown') { sendKey(' '); e.preventDefault(); return true; }
        if (e.key === 'PageUp') { sendKey('-'); e.preventDefault(); return true; }
        if (e.altKey || e.ctrlKey || e.metaKey) {
            if (!e.ctrlKey && !e.metaKey) e.preventDefault();
            return true;
        }
        if (e.key.length === 1) {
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
