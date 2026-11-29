/**
 * tactical-peek.js — Wave 6E Hold-to-Peek Isometric Overhead Lift & Opt-In Pointer Lock (Alt+M)
 * Never binds bare ASCII roguelike command keys (uses Alt+V, Shift+Space, Alt+M, or HUD buttons).
 * Pure UMD module gated by YASD_FLAGS.TACTICAL_PEEK_3D.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.TacticalPeek3D = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    let _peeking = false;
    let _savedIso = null;
    let _wired = false;

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.TACTICAL_PEEK_3D !== false;
    }

    function setPeek(active) {
        if (!isEnabled()) return false;
        const app = root && root.app;
        const d3d = app && (app.dungeon3d || app.d3d);
        if (!d3d) return false;
        const next = Boolean(active);
        if (next === _peeking) return next;
        _peeking = next;
        if (next) {
            _savedIso = Boolean(d3d.isIsometricMode);
            if (typeof d3d.setCameraProjectionMode === 'function') d3d.setCameraProjectionMode('isometric');
            else d3d.isIsometricMode = true;
        } else if (_savedIso !== null) {
            if (typeof d3d.setCameraProjectionMode === 'function') d3d.setCameraProjectionMode(_savedIso ? 'isometric' : 'firstperson');
            else d3d.isIsometricMode = _savedIso;
            _savedIso = null;
        }
        const btn = typeof document !== 'undefined' && document.getElementById('btn-w6-peek');
        if (btn) btn.classList.toggle('active', _peeking);
        return _peeking;
    }

    function togglePointerLock() {
        if (!isEnabled() || typeof document === 'undefined') return false;
        const canvas = document.getElementById('viewport-canvas');
        if (!canvas) return false;
        if (document.pointerLockElement === canvas) {
            try { document.exitPointerLock(); } catch (_) {}
            return false;
        }
        if (typeof canvas.requestPointerLock === 'function') {
            try { canvas.requestPointerLock(); return true; } catch (_) {}
        }
        return false;
    }

    function mountControls() {
        if (_wired || typeof document === 'undefined' || !document.body) return;
        _wired = true;
        const wrap = document.createElement('div');
        wrap.id = 'w6-peek-controls';
        wrap.className = 'w6-peek-controls';

        const peekBtn = document.createElement('button');
        peekBtn.type = 'button';
        peekBtn.id = 'btn-w6-peek';
        peekBtn.className = 'w6-peek-btn';
        peekBtn.title = 'Hold to Peek Overhead [Alt+V]';
        peekBtn.textContent = '👁 Peek';
        peekBtn.addEventListener('pointerdown', () => setPeek(true));
        peekBtn.addEventListener('pointerup', () => setPeek(false));
        peekBtn.addEventListener('pointerleave', () => { if (_peeking) setPeek(false); });

        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.id = 'btn-w6-mouse-lock';
        lockBtn.className = 'w6-peek-btn';
        lockBtn.title = 'Toggle Mouse Freelook Pointer Lock [Alt+M]';
        lockBtn.textContent = '🎯 Look';
        lockBtn.addEventListener('click', () => { togglePointerLock(); lockBtn.blur(); });

        wrap.appendChild(peekBtn);
        wrap.appendChild(lockBtn);
        document.body.appendChild(wrap);

        root.addEventListener('keydown', (e) => {
            if (!isEnabled() || !e.altKey) return;
            const k = String(e.key || '').toLowerCase();
            if (k === 'v') { e.preventDefault(); setPeek(!_peeking); }
            else if (k === 'm') { e.preventDefault(); togglePointerLock(); }
        });
        document.addEventListener('pointerlockchange', () => {
            const canvas = document.getElementById('viewport-canvas');
            lockBtn.classList.toggle('active', Boolean(canvas && document.pointerLockElement === canvas));
        });
    }

    function sync(frame) {
        if (!isEnabled()) return;
        mountControls();
        const wrap = typeof document !== 'undefined' && document.getElementById('w6-peek-controls');
        if (!wrap) return;
        const inPlay = Boolean(frame && frame.phase === 'play' && !(frame.ui && frame.ui.overlay > 0));
        wrap.style.display = inPlay ? 'flex' : 'none';
        if (!inPlay && _peeking) setPeek(false);
    }

    return { isEnabled, setPeek, togglePointerLock, sync };
});
