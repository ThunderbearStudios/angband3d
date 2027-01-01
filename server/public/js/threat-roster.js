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

    function getVisibleRectById(id, vw, vh, minSize) {
        if (typeof document === 'undefined') return null;
        const el = document.getElementById(id);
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

        if (isNarrow) {
            const width = Math.max(120, Math.min(210, vw - 24));
            const height = Number(o.rosterHeight) > 0 ? Number(o.rosterHeight) : 108;
            const mm = minimapRect ? minimapRect.bottom : 0;
            const cp = charPanelRect ? charPanelRect.bottom : 0;
            const bn = bannerRect ? bannerRect.bottom : 0;
            const top = Math.max(156, Math.ceil(Math.max(mm, cp, bn)) + 8);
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
                maxWidth: 'min(210px, calc(100vw - 24px))'
            };
        }

        const width = Number(o.rosterWidth) > 0 ? Number(o.rosterWidth) : Math.min(240, Math.max(160, Math.round(vw * 0.44)));
        const height = Number(o.rosterHeight) > 0 ? Number(o.rosterHeight) : 200;
        let top = 56;
        let right = 12;
        let mode = 'desktop-default';

        if (chronicleRect && chronicleRect.right > vw * 0.5) {
            const shiftedRight = Math.max(12, Math.round(vw - chronicleRect.left + 12));
            const candidateLeft = vw - shiftedRight - width;
            const minFromMinimap = (minimapRect && minimapRect.right < vw * 0.6) ? Math.ceil(minimapRect.right) + 12 : 12;
            const minSafeLeft = Math.max(minFromMinimap, Math.round(vw * 0.42));
            const leftCandidateRect = makeRect(candidateLeft, top, width, height);
            const hitsMinimap = minimapRect ? rectsOverlap(leftCandidateRect, minimapRect) : false;
            const fitsUnder = chronicleRect.bottom + 12 + height <= vh - 12;

            if ((candidateLeft >= minSafeLeft || !fitsUnder) && candidateLeft >= minFromMinimap && !hitsMinimap) {
                right = shiftedRight;
                mode = 'desktop-left-of-chronicle';
            } else {
                top = Math.ceil(chronicleRect.bottom + 12);
                right = 12;
                mode = 'desktop-under-chronicle';
            }
        }

        if (minimapRect) {
            const curRect = makeRect(vw - right - width, top, width, height);
            if (rectsOverlap(curRect, minimapRect)) {
                top = Math.max(top, Math.ceil(minimapRect.bottom + 12));
            }
        }

        if (chronicleRect) {
            const curRect = makeRect(vw - right - width, top, width, height);
            if (rectsOverlap(curRect, chronicleRect)) {
                top = Math.ceil(chronicleRect.bottom + 12);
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
            maxWidth: 'min(240px, 44vw)'
        };
    }

    function syncDockPosition(forceOpts) {
        if (typeof document === 'undefined') return null;
        const el = document.getElementById('yasd-threat-roster');
        if (!el) return null;
        const rect = computeDockRect(forceOpts);
        const dockSig = `${rect.mode}|${rect.top}|${rect.right}|${rect.maxWidth}`;
        if (dockSig === _lastDockSig) return rect;
        _lastDockSig = dockSig;
        el.style.top = `${rect.top}px`;
        el.style.right = `${rect.right}px`;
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

    function attachDockObservers() {
        if (_observersAttached || typeof window === 'undefined' || typeof document === 'undefined') return;
        _observersAttached = true;
        window.addEventListener('resize', scheduleDockSync, { passive: true });
        const watchedIds = ['chronicle-window', 'minimap-container', 'char-panel', 'top-message-banner'];
        if (typeof MutationObserver === 'function') {
            const mo = new MutationObserver(scheduleDockSync);
            for (let i = 0; i < watchedIds.length; i++) {
                const node = document.getElementById(watchedIds[i]);
                if (node) mo.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
            }
        }
        if (typeof ResizeObserver === 'function') {
            const ro = new ResizeObserver(scheduleDockSync);
            for (let i = 0; i < watchedIds.length; i++) {
                const node = document.getElementById(watchedIds[i]);
                if (node) ro.observe(node);
            }
        }
    }

    function ensureEl() {
        if (typeof document === 'undefined' || !document.body) return null;
        let el = document.getElementById('yasd-threat-roster');
        if (!el) {
            el = document.createElement('div');
            el.id = 'yasd-threat-roster';
            el.className = 'w6-threat-roster';
            el.setAttribute('aria-label', 'Visible Threats');
            document.body.appendChild(el);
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

    return { isEnabled, collectThreats, sync, computeDockRect, syncDockPosition };
});
