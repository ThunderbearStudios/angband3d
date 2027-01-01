/**
 * threat-roster.js — Wave 6E Compact Digest-Gated Visible Hostiles Strip
 * Displays up to 6 nearest visible hostiles (glyph, name, HP bar, distance, bearing arrow).
 * Clicking targets/faces via 1-packet sendTargetXY without stealing focus or overriding NeedsTerminal.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.ThreatRoster = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const MAX_ENTRIES = 6;
    const MAX_NARROW_ENTRIES = 3;
    let _lastSig = '';
    let _lastDockSig = '';
    let _observersAttached = false;
    let _dockRaf = 0;
    let _chronObserver = null;
    let _resizeObserver = null;
    let _resizeHandler = null;

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.THREAT_ROSTER_HUD !== false;
    }

    function isHandheldDom() {
        return typeof document !== 'undefined' && Boolean(
            document.documentElement &&
            document.documentElement.classList &&
            document.documentElement.classList.contains('yasd-handheld')
        );
    }

    function isNarrowViewport() {
        const w = typeof window !== 'undefined' && Number(window.innerWidth) > 0 ? Number(window.innerWidth) : 1024;
        return w <= 600 || isHandheldDom();
    }

    function bearingArrow(dx, dy, yawRad) {
        const worldAngle = Math.atan2(dx, -dy);
        const rel = worldAngle - (Number(yawRad) || 0);
        const oct = Math.round(rel / (Math.PI / 4)) & 7;
        return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][oct] || '↑';
    }

    function collectThreats(frame, yawRad, maxRows) {
        if (!frame || !frame.player || !Array.isArray(frame.monsters)) return [];
        const px = Number(frame.player.x || 0);
        const py = Number(frame.player.y || 0);
        const depth = Number((frame.map && frame.map.depth) ?? frame.player.depth ?? 0);
        const out = [];
        for (let i = 0; i < frame.monsters.length; i++) {
            const m = frame.monsters[i];
            if (!m || m.dead || m.hp <= 0 || m.visible === false) continue;
            if (m.isPet || m.pet || m.friendly || m.peaceful || m.shopkeeper) continue;
            if (depth === 0 && !m.provoked && !m.attackedPlayer) continue;
            const dx = (m.x ?? px) - px;
            const dy = (m.y ?? py) - py;
            const dist = Math.round(Math.hypot(dx, dy));
            const maxHp = Math.max(1, Number(m.max_hp || m.hp_max || m.mhp || m.hp || 1));
            const pct = Math.max(0, Math.min(100, Math.round((Number(m.hp || maxHp) / maxHp) * 100)));
            out.push({
                id: m.idx || m.id || i,
                x: m.x,
                y: m.y,
                glyph: m.g || m.glyph || 'M',
                name: String(m.name || m.race || 'Creature'),
                pct,
                dist,
                arrow: bearingArrow(dx, dy, yawRad)
            });
        }
        out.sort((a, b) => a.dist - b.dist);
        const limit = Number.isFinite(maxRows) && maxRows > 0
            ? Math.floor(maxRows)
            : (isNarrowViewport() ? MAX_NARROW_ENTRIES : MAX_ENTRIES);
        return out.slice(0, limit);
    }

    function rectsOverlap(a, b) {
        if (!a || !b) return false;
        return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    }

    function makeRect(left, top, width, height) {
        return { left, top, right: left + width, bottom: top + height, width, height };
    }

    function getVisibleRectByEl(el, vw, vh, minSize) {
        if (!el || el.hidden || (el.classList && el.classList.contains('hidden'))) return null;
        if (typeof getComputedStyle === 'function') {
            const st = getComputedStyle(el);
            if (!st || st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return null;
        }
        const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        const minDim = Number(minSize) > 0 ? Number(minSize) : 40;
        if (!r || r.width <= minDim || r.height <= minDim) return null;
        if (r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh) return null;
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }

    function getVisibleRectById(id, vw, vh, minSize) {
        if (typeof document === 'undefined') return null;
        return getVisibleRectByEl(document.getElementById(id), vw, vh, minSize);
    }

    function getVisibleRectBySelector(selector, vw, vh, minSize) {
        if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null;
        return getVisibleRectByEl(document.querySelector(selector), vw, vh, minSize);
    }

    function computeDockRect(opts) {
        const o = opts && typeof opts === 'object' ? opts : {};
        const vw = Number(o.viewportWidth) > 0
            ? Number(o.viewportWidth)
            : (typeof window !== 'undefined' && Number(window.innerWidth) > 0 ? Number(window.innerWidth) : 1024);
        const vh = Number(o.viewportHeight) > 0
            ? Number(o.viewportHeight)
            : (typeof window !== 'undefined' && Number(window.innerHeight) > 0 ? Number(window.innerHeight) : 768);
        const handheld = typeof o.isHandheld === 'boolean' ? o.isHandheld : isHandheldDom();
        const isNarrow = vw <= 600 || handheld;

        const chronicleRect = o.chronicleRect !== undefined ? o.chronicleRect : getVisibleRectById('chronicle-window', vw, vh, 40);
        const minimapRect = o.minimapRect !== undefined ? o.minimapRect : getVisibleRectById('minimap-container', vw, vh, 16);
        const charPanelRect = o.charPanelRect !== undefined ? o.charPanelRect : getVisibleRectById('char-panel', vw, vh, 16);
        const bannerRect = o.bannerRect !== undefined ? o.bannerRect : getVisibleRectById('top-message-banner', vw, vh, 16);
        const compassRect = o.compassRect !== undefined ? o.compassRect : (getVisibleRectById('compass-tape', vw, vh, 16) || getVisibleRectBySelector('.yasd-compass-tape', vw, vh, 16));

        if (isNarrow) {
            const width = Math.max(120, Math.min(210, vw - 24));
            const height = Number(o.rosterHeight) > 0 ? Number(o.rosterHeight) : 108;
            const mm = minimapRect ? minimapRect.bottom : 0;
            const cp = charPanelRect ? charPanelRect.bottom : 0;
            const bn = bannerRect ? bannerRect.bottom : 0;
            const maxDomBottom = Math.max(mm, cp, bn);
            const domTop = maxDomBottom > 0 ? Math.ceil(maxDomBottom) + 8 : 0;
            const topFromDom = domTop > 156;
            const top = topFromDom ? domTop : 156;
            const right = 12;
            const left = Math.max(12, vw - right - width);
            return {
                mode: 'mobile',
                isNarrow: true,
                maxRows: MAX_NARROW_ENTRIES,
                top,
                right,
                left,
                bottom: top + height,
                width,
                height,
                topFromDom,
                rightFromDom: false,
                maxWidth: 'min(210px, calc(100vw - 24px))'
            };
        }

        const width = Number(o.rosterWidth) > 0 ? Number(o.rosterWidth) : Math.min(240, Math.max(160, Math.round(vw * 0.44)));
        const height = Number(o.rosterHeight) > 0 ? Number(o.rosterHeight) : 200;
        let top = 56;
        let right = 12;
        let topFromDom = false;
        let rightFromDom = false;
        let mode = 'desktop-default';

        if (chronicleRect && chronicleRect.right > vw * 0.5) {
            const fitsUnder = chronicleRect.bottom + 10 + height <= vh - 76;
            if (fitsUnder) {
                top = Math.ceil(chronicleRect.bottom + 10);
                topFromDom = true;
                right = 12;
                mode = 'desktop-under-chronicle';
            } else {
                const shiftedRight = Math.max(12, Math.round(vw - chronicleRect.left + 12));
                const candidateLeft = vw - shiftedRight - width;
                const minFromMinimap = (minimapRect && minimapRect.right < vw * 0.6) ? Math.ceil(minimapRect.right) + 12 : 12;
                if (candidateLeft >= minFromMinimap) {
                    const leftCandidateRect = makeRect(candidateLeft, top, width, height);
                    const hitsCompass = compassRect ? rectsOverlap(leftCandidateRect, compassRect) : false;
                    const hitsMinimap = minimapRect ? rectsOverlap(leftCandidateRect, minimapRect) : false;
                    if (hitsCompass || hitsMinimap) {
                        const clearCompass = Math.ceil((compassRect ? compassRect.bottom : 80) + 10);
                        const clearMinimap = (hitsMinimap && minimapRect) ? Math.ceil(minimapRect.bottom + 12) : 0;
                        const cleared = Math.max(clearCompass, clearMinimap);
                        if (cleared > top) {
                            top = cleared;
                            topFromDom = true;
                        }
                    }
                    right = shiftedRight;
                    rightFromDom = true;
                    mode = 'desktop-left-of-chronicle';
                } else {
                    top = Math.ceil(chronicleRect.bottom + 10);
                    topFromDom = true;
                    right = 12;
                    mode = 'desktop-under-chronicle';
                }
            }
        }

        if (compassRect) {
            const curRect = makeRect(vw - right - width, top, width, height);
            if (rectsOverlap(curRect, compassRect)) {
                const cleared = Math.ceil(compassRect.bottom + 10);
                if (cleared > top) {
                    top = cleared;
                    topFromDom = true;
                }
            }
        }

        if (minimapRect) {
            const curRect = makeRect(vw - right - width, top, width, height);
            if (rectsOverlap(curRect, minimapRect)) {
                const cleared = Math.ceil(minimapRect.bottom + 12);
                if (cleared > top) {
                    top = cleared;
                    topFromDom = true;
                }
            }
        }

        if (chronicleRect) {
            const curRect = makeRect(vw - right - width, top, width, height);
            if (rectsOverlap(curRect, chronicleRect)) {
                top = Math.ceil(chronicleRect.bottom + 10);
                topFromDom = true;
                mode = 'desktop-under-chronicle';
            }
        }

        const left = Math.max(12, vw - right - width);
        return {
            mode,
            isNarrow: false,
            maxRows: MAX_ENTRIES,
            top,
            right,
            left,
            bottom: top + height,
            width,
            height,
            topFromDom,
            rightFromDom,
            maxWidth: 'min(240px, 44vw)'
        };
    }

    function syncDockPosition(forceOpts) {
        if (typeof document === 'undefined') return null;
        const el = document.getElementById('yasd-threat-roster');
        if (!el) return null;
        const rect = computeDockRect(forceOpts);
        const dockSig = `${rect.mode}|${rect.top}|${rect.right}|${rect.topFromDom ? 1 : 0}|${rect.rightFromDom ? 1 : 0}|${rect.maxWidth}`;
        if (dockSig === _lastDockSig) return rect;
        _lastDockSig = dockSig;
        const topPx = Math.round(rect.top);
        const rightPx = Math.round(rect.right);
        el.style.top = rect.topFromDom
            ? `max(${topPx}px, var(--safe-top, 0px))`
            : `calc(${topPx}px + var(--safe-top, 0px))`;
        el.style.right = rect.rightFromDom
            ? `max(${rightPx}px, var(--safe-right, 0px))`
            : `calc(${rightPx}px + var(--safe-right, 0px))`;
        el.style.left = 'auto';
        el.style.maxWidth = rect.maxWidth;
        el.dataset.dockMode = rect.mode;
        return rect;
    }

    function scheduleDockSync() {
        if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            syncDockPosition();
            return;
        }
        if (_dockRaf) return;
        _dockRaf = window.requestAnimationFrame(() => {
            _dockRaf = 0;
            const el = typeof document !== 'undefined' ? document.getElementById('yasd-threat-roster') : null;
            if (el && el.style.display !== 'none') syncDockPosition();
        });
    }

    function detachDockObservers() {
        if (_dockRaf && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(_dockRaf);
        }
        _dockRaf = 0;
        if (_resizeHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('resize', _resizeHandler);
        }
        _resizeHandler = null;
        if (_chronObserver && typeof _chronObserver.disconnect === 'function') {
            _chronObserver.disconnect();
        }
        _chronObserver = null;
        if (_resizeObserver && typeof _resizeObserver.disconnect === 'function') {
            _resizeObserver.disconnect();
        }
        _resizeObserver = null;
        _observersAttached = false;
    }

    function attachDockObservers() {
        if (_observersAttached || typeof window === 'undefined' || typeof document === 'undefined') return;
        detachDockObservers();
        _observersAttached = true;
        _resizeHandler = scheduleDockSync;
        window.addEventListener('resize', _resizeHandler, { passive: true });
        const watchedIds = ['chronicle-window', 'minimap-container', 'char-panel', 'top-message-banner', 'compass-tape'];
        const watchedNodes = [];
        for (let i = 0; i < watchedIds.length; i++) {
            const node = document.getElementById(watchedIds[i]);
            if (node) watchedNodes.push(node);
        }
        const compassNode = typeof document.querySelector === 'function' ? document.querySelector('.yasd-compass-tape') : null;
        if (compassNode && watchedNodes.indexOf(compassNode) === -1) watchedNodes.push(compassNode);
        if (typeof MutationObserver === 'function') {
            _chronObserver = new MutationObserver(scheduleDockSync);
            for (let i = 0; i < watchedNodes.length; i++) {
                _chronObserver.observe(watchedNodes[i], { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
            }
        }
        if (typeof ResizeObserver === 'function') {
            _resizeObserver = new ResizeObserver(scheduleDockSync);
            for (let i = 0; i < watchedNodes.length; i++) {
                _resizeObserver.observe(watchedNodes[i]);
            }
        }
    }

    function ensureEl() {
        if (typeof document === 'undefined') return null;
        const mountParent = (typeof document.getElementById === 'function' && document.getElementById('app-container')) || document.body;
        if (!mountParent) return null;
        let el = document.getElementById('yasd-threat-roster');
        if (!el) {
            el = document.createElement('div');
            el.id = 'yasd-threat-roster';
            el.className = 'w6-threat-roster';
            el.setAttribute('aria-label', 'Visible Threats');
            mountParent.appendChild(el);
        } else if (el.parentNode !== mountParent) {
            mountParent.appendChild(el);
        }
        attachDockObservers();
        return el;
    }

    function sync(frame, yawRad) {
        if (!isEnabled()) return null;
        const el = ensureEl();
        if (!el) return null;
        const inPlay = Boolean(frame && frame.phase === 'play' && !(frame.ui && frame.ui.overlay > 0));
        if (!inPlay) {
            if (_lastSig !== 'hidden') {
                _lastSig = 'hidden';
                el.style.display = 'none';
            }
            return [];
        }
        const maxRows = isNarrowViewport() ? MAX_NARROW_ENTRIES : MAX_ENTRIES;
        const items = collectThreats(frame, yawRad, maxRows);
        const sig = `${maxRows}@` + items.map((t) => `${t.x},${t.y}:${t.name}:${t.pct}:${t.arrow}`).join('|');
        if (sig === _lastSig) {
            if (items.length > 0 && !_lastDockSig) syncDockPosition();
            return items;
        }
        _lastSig = sig;
        el.style.display = items.length > 0 ? 'flex' : 'none';
        el.textContent = '';

        for (let i = 0; i < items.length; i++) {
            const t = items[i];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'w6-threat-row';
            btn.title = `Target ${t.name} (${t.x}, ${t.y})`;

            const gl = document.createElement('span');
            gl.className = 'w6-threat-glyph';
            gl.textContent = t.glyph;

            const meta = document.createElement('span');
            meta.className = 'w6-threat-meta';
            const nm = document.createElement('span');
            nm.className = 'w6-threat-name';
            nm.textContent = t.name;
            const trk = document.createElement('span');
            trk.className = 'w6-threat-hp-track';
            const fill = document.createElement('span');
            fill.className = 'w6-threat-hp-fill';
            fill.style.width = `${t.pct}%`;
            trk.appendChild(fill);
            meta.appendChild(nm);
            meta.appendChild(trk);

            const dst = document.createElement('span');
            dst.className = 'w6-threat-dist';
            dst.textContent = `${t.arrow} ${t.dist}`;

            btn.appendChild(gl);
            btn.appendChild(meta);
            btn.appendChild(dst);
            btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                btn.blur();
                const app = root && (root.__app || root.app);
                const r = String((app && typeof app.getActiveRealm === 'function' ? app.getActiveRealm() : '') || (root && root.__activeRealm) || 'angband').toLowerCase();
                if ((r === 'silq' || r === 'nethack') && app && app.dungeon && app.dungeon.camera) {
                    const dx = t.x - app.dungeon.px;
                    const dz = t.y - app.dungeon.py;
                    if (dx !== 0 || dz !== 0) {
                        const yaw = Math.atan2(-dx, -dz);
                        app.dungeon.targetYaw = yaw;
                        app.dungeon.yaw = yaw;
                    }
                    return;
                }
                const net = app && (app.network || app.net);
                if (net && typeof net.sendTargetXY === 'function') {
                    net.sendTargetXY(t.x, t.y);
                }
            });
            el.appendChild(btn);
        }
        if (items.length > 0) syncDockPosition();
        return items;
    }

    function dispose() {
        detachDockObservers();
        _lastSig = '';
        _lastDockSig = '';
        if (typeof document !== 'undefined') {
            const el = document.getElementById('yasd-threat-roster');
            if (el && el.parentNode) el.parentNode.removeChild(el);
        }
    }

    return { isEnabled, collectThreats, sync, computeDockRect, syncDockPosition, dispose };
});
