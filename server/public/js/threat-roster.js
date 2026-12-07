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
    let _lastSig = '';

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.THREAT_ROSTER_HUD !== false;
    }

    function bearingArrow(dx, dy, yawRad) {
        const worldAngle = Math.atan2(dx, -dy);
        const rel = worldAngle - (Number(yawRad) || 0);
        const oct = Math.round(rel / (Math.PI / 4)) & 7;
        return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][oct] || '↑';
    }

    function collectThreats(frame, yawRad) {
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
        return out.slice(0, MAX_ENTRIES);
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
        const items = collectThreats(frame, yawRad);
        const sig = items.map((t) => `${t.x},${t.y}:${t.name}:${t.pct}:${t.arrow}`).join('|');
        if (sig === _lastSig) return items;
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
        return items;
    }

    return { isEnabled, collectThreats, sync };
});
