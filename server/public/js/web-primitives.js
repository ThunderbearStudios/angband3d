(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else {
        const api = factory();
        root.YasdPrimitives = api;
        root.YasdWebPrimitives = api;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const NATIVE_DIALOG_IDS = [
        'death-modal', 'load-modal', 'pause-modal', 'guide-modal', 'pwa-modal',
        'demo-modal', 'queue-modal', 'realm-selector-modal', 'command-palette-modal',
        'chronicle-sketch-modal'
    ];
    const EXTRA_DIALOG_IDS = ['item-sheet', 'yasd-settings-dialog'];
    const AUDIO_TRIGGER_ANCHORS = Object.freeze({
        'btn-sound-config': '--yasd-audio-hud',
        'btn-menu-audio-settings': '--yasd-audio-menu',
        'btn-global-audio-config': '--yasd-audio-global',
        'btn-term-audio-config': '--yasd-audio-term',
        'btn-sanctum-audio-config': '--yasd-audio-sanctum'
    });
    const AUDIO_TRIGGER_IDS = Object.freeze([...Object.keys(AUDIO_TRIGGER_ANCHORS), 'btn-top-music']);
    const VI_DEFAULT_REALMS = new Set(['rogue', 'nethack', 'dcss', 'brogue']);
    const VI_KEY_MAP = { k: 8, j: 2, h: 4, l: 6, y: 7, u: 9, b: 1, n: 3 };
    let _initialized = false;
    let _vtActive = false;
    let _popoverInvokers = new WeakMap();

    function isViDefaultRealm(realm) {
        return VI_DEFAULT_REALMS.has(String(realm || '').toLowerCase());
    }

    /**
     * Resolves camera-relative Vi-keys (h/j/k/l/y/u/b/n) to numpad sector 1..9 + Shift run.
     * Auto-enabled for Rogue, NetHack, DCSS, and Brogue unless explicitly set to 'off'.
     */
    function resolveViKeyDir(key, opts = {}) {
        const viMode = opts.viMode;
        const enabled = viMode === 'on' || viMode === true ||
            (viMode !== 'off' && viMode !== false && isViDefaultRealm(opts.realm));
        if (!enabled || typeof key !== 'string' || key.length !== 1) return null;
        const dir = VI_KEY_MAP[key.toLowerCase()];
        if (!dir) return null;
        return { dir, isRun: Boolean(opts.shiftKey || (key >= 'A' && key <= 'Z')) };
    }

    function openDialog(el) {
        if (!el) return false;
        el.classList.remove('hidden');
        if (el.style && el.style.display === 'none') el.style.display = '';
        if (typeof el.showModal === 'function' && !el.open) {
            try { el.showModal(); } catch (_) {}
        }
        return true;
    }

    function closeDialog(el) {
        if (!el) return false;
        el.classList.add('hidden');
        if (typeof el.close === 'function' && el.open) {
            try { el.close(); } catch (_) {}
        }
        return true;
    }

    function bindSafariClosedByFallback(dlg) {
        if (!dlg || dlg._yasdClosedByBound) return;
        dlg._yasdClosedByBound = true;
        if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
            dlg.addEventListener('click', (event) => {
                if (event.target !== dlg) return;
                const rect = dlg.getBoundingClientRect();
                const inside = rect.top <= event.clientY && event.clientY <= rect.top + rect.height &&
                    rect.left <= event.clientX && event.clientX <= rect.left + rect.width;
                if (!inside && typeof dlg.close === 'function') {
                    try { dlg.close(); } catch (_) {}
                }
            });
        }
    }

    function dispatchDialogNativeClose(id) {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        const app = window.__app || null;
        switch (id) {
            case 'pause-modal':
                if (app && typeof app.resumeGame === 'function') app.resumeGame();
                break;
            case 'load-modal':
                document.getElementById('btn-load-back')?.click();
                break;
            case 'guide-modal':
                document.getElementById('btn-guide-close')?.click();
                break;
            case 'pwa-modal':
                document.getElementById('btn-pwa-close')?.click();
                break;
            case 'command-palette-modal':
                window.CommandPalette?.hide?.();
                break;
            case 'realm-selector-modal':
                window.RealmCarousel?.close?.();
                break;
            case 'demo-modal':
                window.demoPlayer?.close?.();
                break;
            case 'queue-modal':
                document.getElementById('btn-queue-cancel')?.click();
                break;
            case 'chronicle-sketch-modal':
                document.getElementById('btn-close-sketch-modal')?.click();
                break;
            case 'death-modal':
                app?.hud?.hideDeathModal?.();
                break;
            default:
                break;
        }
    }

    function syncDialogWithVisibility(dlg) {
        if (!dlg || dlg._yasdSyncing) return;
        const shouldOpen = !dlg.classList.contains('hidden') && dlg.style.display !== 'none';
        dlg._yasdSyncing = true;
        try {
            if (shouldOpen && !dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
            else if (!shouldOpen && dlg.open && typeof dlg.close === 'function') dlg.close();
        } catch (_) {
        } finally {
            dlg._yasdSyncing = false;
        }
    }

    function initDialogs() {
        if (typeof document === 'undefined') return;
        for (const id of [...NATIVE_DIALOG_IDS, ...EXTRA_DIALOG_IDS]) {
            const el = document.getElementById(id);
            if (el && el.tagName === 'DIALOG') bindSafariClosedByFallback(el);
        }
        for (const id of NATIVE_DIALOG_IDS) {
            const dlg = document.getElementById(id);
            if (!dlg || dlg.tagName !== 'DIALOG' || dlg._yasdManaged) continue;
            dlg._yasdManaged = true;
            if (typeof MutationObserver !== 'undefined') {
                const mo = new MutationObserver(() => syncDialogWithVisibility(dlg));
                mo.observe(dlg, { attributes: true, attributeFilter: ['class', 'style'] });
            }
            dlg.addEventListener('close', () => {
                if (dlg._yasdSyncing) return;
                if (!dlg.classList.contains('hidden')) {
                    dlg._yasdSyncing = true;
                    dlg.classList.add('hidden');
                    dlg._yasdSyncing = false;
                    dispatchDialogNativeClose(id);
                }
            });
            syncDialogWithVisibility(dlg);
        }
    }

    function populateActionMorePopover(pop) {
        if (!pop || typeof document === 'undefined') return;
        const actionBar = document.getElementById('action-bar');
        if (!actionBar) return;
        pop.textContent = '';

        const app = (typeof window !== 'undefined' && window.__app) ? window.__app : null;
        const frame = (app && app.lastFrame) || null;
        const realm = String((app && typeof app.getActiveRealm === 'function' ? app.getActiveRealm() : '') || (typeof window !== 'undefined' && window.activeRealm) || 'angband').toLowerCase();
        const rub = (typeof window !== 'undefined' && window.RealmUniqueBar) ? window.RealmUniqueBar : null;
        const spec = (rub && typeof rub.buildSpec === 'function') ? rub.buildSpec(frame, realm) : null;
        const realmChipKeys = new Set();
        const closePop = () => {
            if (typeof pop.hidePopover === 'function') { try { pop.hidePopover(); } catch (_) {} }
            else pop.classList.remove('is-open', ':popover-open');
        };

        if (spec && Array.isArray(spec.chips) && spec.chips.length > 0) {
            const sec = document.createElement('div');
            sec.className = 'action-more-realm-section';
            const head = document.createElement('div');
            head.className = 'action-more-realm-head';
            const badge = document.createElement('span');
            badge.className = 'action-more-realm-badge';
            badge.textContent = spec.badge || realm;
            badge.title = spec.title || '';
            const tag = document.createElement('span');
            tag.className = 'action-more-realm-tag';
            tag.textContent = 'Realm Unique';
            head.appendChild(badge);
            head.appendChild(tag);
            sec.appendChild(head);

            const rGrid = document.createElement('div');
            rGrid.className = 'action-more-grid action-more-realm-grid';
            for (let i = 0; i < spec.chips.length; i++) {
                const chip = spec.chips[i];
                if (chip.key) realmChipKeys.add(`${chip.id}:${String(chip.key).toLowerCase()}`);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'action-more-item is-realm-exclusive' + (chip.active ? ' active' : '');
                btn.dataset.cmdId = chip.id;
                btn.dataset.key = chip.key;
                btn.title = chip.hint || `${chip.label} [${chip.key}]`;
                const txt = document.createElement('span');
                txt.textContent = chip.label;
                const kbd = document.createElement('kbd');
                kbd.textContent = chip.key === 'tab' ? 'Tab' : chip.key;
                btn.appendChild(txt);
                btn.appendChild(kbd);
                btn.addEventListener('click', (ev) => {
                    ev.preventDefault();
                    closePop();
                    if (rub && typeof rub.dispatchChip === 'function') rub.dispatchChip(chip);
                });
                rGrid.appendChild(btn);
            }
            sec.appendChild(rGrid);
            pop.appendChild(sec);

            const div = document.createElement('div');
            div.className = 'action-more-divider';
            div.textContent = 'Standard Actions';
            pop.appendChild(div);
        }

        const grid = document.createElement('div');
        grid.className = 'action-more-grid';
        const btns = Array.from(actionBar.querySelectorAll('.action-btn'));
        for (const btn of btns) {
            if (!btn.id || btn.id === 'btn-action-more' || btn.id === 'btn-command-palette') continue;
            if (btn.dataset.realmHidden === '1' || btn.dataset.contextHidden === '1') continue;
            if (btn.id === 'btn-stair' && !btn.classList.contains('stair-active')) continue;
            if (btn.classList.contains('context-tile-btn') && btn.classList.contains('hidden')) continue;
            const cs = typeof getComputedStyle === 'function' ? getComputedStyle(btn) : null;
            if (cs && cs.display !== 'none') continue;
            if (btn.style.display === 'none' && btn.hasAttribute('data-hotbar-primary')) continue;
            const shortId = btn.id.replace(/^btn-/, '');
            const kbd = btn.querySelector('kbd');
            const kTxt = kbd ? kbd.textContent.trim().toLowerCase() : '';
            if (kTxt && realmChipKeys.has(`${shortId}:${kTxt}`)) continue;
            const clone = document.createElement('button');
            clone.type = 'button';
            clone.className = 'action-more-item';
            clone.setAttribute('data-proxy-for', btn.id);
            clone.title = btn.title || '';
            const lbl = btn.querySelector('.act-label, #hero-action-text');
            const text = (lbl ? lbl.textContent : btn.textContent || '').replace(/\s+/g, ' ').trim();
            const txtSpan = document.createElement('span');
            txtSpan.textContent = text;
            clone.appendChild(txtSpan);
            if (kbd && kbd.textContent) {
                const k = document.createElement('kbd');
                k.textContent = kbd.textContent.trim();
                clone.appendChild(k);
            }
            clone.addEventListener('click', (ev) => {
                ev.preventDefault();
                closePop();
                btn.click();
            });
            grid.appendChild(clone);
        }
        const paletteBtn = document.createElement('button');
        paletteBtn.type = 'button';
        paletteBtn.className = 'action-more-item action-more-compendium';
        paletteBtn.setAttribute('data-open-cmd-modal', '1');
        const palLbl = document.createElement('span');
        palLbl.textContent = 'All Commands';
        const palKbd = document.createElement('kbd');
        palKbd.textContent = 'Ctrl+K';
        paletteBtn.appendChild(palLbl);
        paletteBtn.appendChild(palKbd);
        paletteBtn.addEventListener('click', () => {
            closePop();
            window.CommandPalette?.show?.(window.__app?.getAppState?.() || 'game');
        });
        grid.appendChild(paletteBtn);
        pop.appendChild(grid);
    }

    function supportsCssAnchorPositioning() {
        return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' &&
            CSS.supports('anchor-name: --x') && CSS.supports('position-area: block-end');
    }

    function getVisibleRect(el) {
        if (!el || typeof el.getBoundingClientRect !== 'function') return null;
        const rect = el.getBoundingClientRect();
        if (!rect || !(rect.width > 0 && rect.height > 0)) return null;
        return rect;
    }

    function syncAudioTriggerState(activeInvoker) {
        if (typeof document === 'undefined') return;
        for (const id of AUDIO_TRIGGER_IDS) {
            const btn = document.getElementById(id);
            if (!btn) continue;
            const isActive = Boolean(activeInvoker && btn === activeInvoker);
            btn.setAttribute('aria-expanded', isActive ? 'true' : 'false');
            btn.classList.toggle('active', isActive);
        }
    }

    function positionPopoverFallback(pop, anchorEl, forceFallback = false) {
        if (!pop) return;
        const rect = getVisibleRect(anchorEl);
        if (!forceFallback && supportsCssAnchorPositioning() && rect) {
            pop.classList.remove('yasd-popover-fallback');
            pop.style.top = '';
            pop.style.right = '';
            pop.style.left = '';
            pop.style.bottom = '';
            return;
        }
        pop.classList.add('yasd-popover-fallback');
        if (pop.id === 'quick-volume-popover') pop.style.positionAnchor = '';
        const margin = 12;
        if (rect && typeof window !== 'undefined') {
            const popW = Math.min(352, Math.max(220, pop.offsetWidth || 352), Math.max(220, window.innerWidth - margin * 2));
            const rightPx = Math.max(margin, Math.min(window.innerWidth - popW - margin, window.innerWidth - rect.right));
            pop.style.right = `${Math.round(rightPx)}px`;
            pop.style.left = 'auto';
            if (rect.top > window.innerHeight * 0.55) {
                const bottomPx = Math.max(margin, Math.min(window.innerHeight - 120, window.innerHeight - rect.top + 8));
                pop.style.bottom = `${Math.round(bottomPx)}px`;
                pop.style.top = 'auto';
            } else {
                const topPx = Math.max(margin, Math.min(window.innerHeight - 180, rect.bottom + 8));
                pop.style.top = `${Math.round(topPx)}px`;
                pop.style.bottom = 'auto';
            }
        } else {
            pop.style.top = '56px';
            pop.style.right = '12px';
            pop.style.left = 'auto';
            pop.style.bottom = 'auto';
        }
    }

    function applyQuickVolumeAnchorOrFallback(qvp, invoker) {
        if (!qvp) return;
        const anchorName = invoker && invoker.id ? AUDIO_TRIGGER_ANCHORS[invoker.id] : null;
        const rect = getVisibleRect(invoker);
        if (anchorName && rect && supportsCssAnchorPositioning()) {
            qvp.style.positionAnchor = anchorName;
            positionPopoverFallback(qvp, invoker, false);
        } else {
            qvp.style.positionAnchor = '';
            positionPopoverFallback(qvp, invoker, true);
        }
    }

    function openPopover(popOrId, invoker = null) {
        if (typeof document === 'undefined') return false;
        const pop = typeof popOrId === 'string' ? document.getElementById(popOrId) : popOrId;
        if (!pop) return false;
        if (invoker) _popoverInvokers.set(pop, invoker);
        else if (pop.id === 'quick-volume-popover') _popoverInvokers.delete(pop);
        if (pop.id === 'quick-volume-popover') {
            window.__app?.audio?.unlock?.();
            window.__app?.syncAudioUI?.();
        }
        pop.classList.remove('hidden');
        const hasNativePop = typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
        if (hasNativePop && typeof pop.showPopover === 'function') {
            if (!pop.matches(':popover-open')) {
                try { pop.showPopover({ source: invoker || undefined }); } catch (_) {
                    try { pop.showPopover(); } catch (_) {}
                }
            } else if (pop.id === 'quick-volume-popover') {
                applyQuickVolumeAnchorOrFallback(pop, invoker);
                syncAudioTriggerState(invoker);
            }
        } else {
            if (pop.id === 'action-more-popover') populateActionMorePopover(pop);
            if (pop.id === 'quick-volume-popover') applyQuickVolumeAnchorOrFallback(pop, invoker);
            else positionPopoverFallback(pop, invoker, !supportsCssAnchorPositioning());
            setPopoverCompatState(pop, true, invoker);
            if (pop.id === 'quick-volume-popover') syncAudioTriggerState(invoker);
        }
        return true;
    }

    function setPopoverCompatState(pop, open, sourceBtn) {
        if (!pop) return;
        if (open) {
            pop.classList.remove('hidden');
            pop.classList.add('is-open', ':popover-open');
            if (sourceBtn) {
                _popoverInvokers.set(pop, sourceBtn);
                sourceBtn.setAttribute('aria-expanded', 'true');
            }
        } else {
            pop.classList.add('hidden');
            pop.classList.remove('is-open', ':popover-open');
            const prev = _popoverInvokers.get(pop);
            if (prev) prev.setAttribute('aria-expanded', 'false');
        }
    }

    function initCommandFallback() {
        if (typeof document === 'undefined' || document._yasdCmdFallbackBound) return;
        const hasNativeCmd = typeof HTMLButtonElement !== 'undefined' && ('commandForElement' in HTMLButtonElement.prototype);
        if (hasNativeCmd) return;
        document._yasdCmdFallbackBound = true;
        document.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('button[commandfor][command]') : null;
            if (!btn) return;
            const targetId = btn.getAttribute('commandfor');
            const cmd = btn.getAttribute('command');
            const target = targetId ? document.getElementById(targetId) : null;
            if (!target || !cmd) return;
            const hasNativePop = typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
            if (cmd === 'toggle-popover') {
                if (hasNativePop && typeof target.togglePopover === 'function') {
                    _popoverInvokers.set(target, btn);
                    try { target.togglePopover({ source: btn }); } catch (_) { target.togglePopover(); }
                } else {
                    const isOpen = target.classList.contains(':popover-open') || !target.classList.contains('hidden');
                    if (!isOpen && target.id === 'action-more-popover') populateActionMorePopover(target);
                    if (!isOpen) {
                        if (target.id === 'quick-volume-popover') applyQuickVolumeAnchorOrFallback(target, btn);
                        else positionPopoverFallback(target, btn);
                    }
                    setPopoverCompatState(target, !isOpen, btn);
                    if (target.id === 'quick-volume-popover') syncAudioTriggerState(!isOpen ? btn : null);
                }
            } else if (cmd === 'show-popover') {
                _popoverInvokers.set(target, btn);
                if (hasNativePop && typeof target.showPopover === 'function') {
                    try { target.showPopover({ source: btn }); } catch (_) { target.showPopover(); }
                } else {
                    if (target.id === 'action-more-popover') populateActionMorePopover(target);
                    if (target.id === 'quick-volume-popover') applyQuickVolumeAnchorOrFallback(target, btn);
                    else positionPopoverFallback(target, btn);
                    setPopoverCompatState(target, true, btn);
                    if (target.id === 'quick-volume-popover') syncAudioTriggerState(btn);
                }
            } else if (cmd === 'hide-popover') {
                if (target.id === 'quick-volume-popover') target._yasdExplicitClose = true;
                if (hasNativePop && typeof target.hidePopover === 'function') target.hidePopover();
                else {
                    setPopoverCompatState(target, false, btn);
                    if (target.id === 'quick-volume-popover') syncAudioTriggerState(null);
                    const invoker = _popoverInvokers.get(target);
                    _popoverInvokers.delete(target);
                    invoker?.focus?.();
                }
            } else if (cmd === 'show-modal') openDialog(target);
            else if (cmd === 'close') closeDialog(target);
        });
    }

    function initPopovers() {
        if (typeof document === 'undefined') return;
        const qvp = document.getElementById('quick-volume-popover');
        if (qvp && !qvp._yasdPopBound) {
            qvp._yasdPopBound = true;
            document.addEventListener('click', (e) => {
                const trigger = e.target && e.target.closest ? e.target.closest(AUDIO_TRIGGER_IDS.map((id) => `#${id}`).join(', ')) : null;
                if (trigger) _popoverInvokers.set(qvp, trigger);
            }, true);
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape') return;
                let isNativeOpen = false;
                if (typeof qvp.matches === 'function') {
                    try { isNativeOpen = qvp.matches(':popover-open'); } catch (_) {}
                }
                const isCompatOpen = !isNativeOpen && !qvp.classList.contains('hidden');
                if (isNativeOpen) {
                    qvp._yasdExplicitClose = true;
                } else if (isCompatOpen) {
                    qvp._yasdExplicitClose = false;
                    if (window.__app && typeof window.__app.hideQuickVolumePopover === 'function') {
                        window.__app.hideQuickVolumePopover();
                    } else {
                        qvp.classList.add('hidden');
                        qvp.classList.remove('is-open', ':popover-open');
                        syncAudioTriggerState(null);
                    }
                    const invoker = _popoverInvokers.get(qvp);
                    _popoverInvokers.delete(qvp);
                    if (invoker && typeof invoker.focus === 'function' && invoker.isConnected) {
                        setTimeout(() => {
                            try { invoker.focus({ preventScroll: true }); } catch (_) { try { invoker.focus(); } catch (_) {} }
                        }, 0);
                    }
                }
            }, true);
            qvp.addEventListener('beforetoggle', (e) => {
                if (e.newState === 'open') {
                    window.__app?.audio?.unlock?.();
                    window.__app?.syncAudioUI?.();
                    qvp.classList.remove('hidden');
                    if (e.source) _popoverInvokers.set(qvp, e.source);
                    const invoker = e.source || _popoverInvokers.get(qvp) || null;
                    applyQuickVolumeAnchorOrFallback(qvp, invoker);
                    syncAudioTriggerState(invoker);
                }
            });
            qvp.addEventListener('toggle', (e) => {
                if (e.newState === 'closed') {
                    qvp.classList.add('hidden');
                    syncAudioTriggerState(null);
                    const invoker = _popoverInvokers.get(qvp);
                    const activeEl = document.activeElement;
                    const focusInsideOrBody = !activeEl || activeEl === document.body || activeEl === document.documentElement || qvp.contains(activeEl);
                    const shouldRestore = Boolean(qvp._yasdExplicitClose || focusInsideOrBody);
                    qvp._yasdExplicitClose = false;
                    _popoverInvokers.delete(qvp);
                    if (shouldRestore && invoker && typeof invoker.focus === 'function' && invoker.isConnected) {
                        setTimeout(() => {
                            try { invoker.focus({ preventScroll: true }); } catch (_) { try { invoker.focus(); } catch (_) {} }
                        }, 0);
                    }
                } else {
                    const invoker = e.source || _popoverInvokers.get(qvp) || null;
                    syncAudioTriggerState(invoker);
                }
            });
            const closeBtn = document.getElementById('btn-popover-close');
            closeBtn?.addEventListener('click', () => {
                qvp._yasdExplicitClose = true;
                const hasNativePop = typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
                if (!hasNativePop) {
                    const invoker = _popoverInvokers.get(qvp);
                    _popoverInvokers.delete(qvp);
                    syncAudioTriggerState(null);
                    if (invoker && typeof invoker.focus === 'function') setTimeout(() => invoker.focus(), 0);
                }
            });
        }

        const amp = document.getElementById('action-more-popover');
        if (amp && !amp._yasdPopBound) {
            amp._yasdPopBound = true;
            amp.addEventListener('beforetoggle', (e) => {
                if (e.newState === 'open') {
                    if (window.DeviceProfile && typeof window.DeviceProfile.isHandheld === 'function' && window.DeviceProfile.isHandheld()) {
                        if (typeof e.preventDefault === 'function') e.preventDefault();
                        return;
                    }
                    populateActionMorePopover(amp);
                    positionPopoverFallback(amp, e.source || document.getElementById('btn-action-more'));
                }
            });
            amp.addEventListener('toggle', (e) => {
                const moreBtn = document.getElementById('btn-action-more');
                if (moreBtn) moreBtn.setAttribute('aria-expanded', e.newState === 'open' ? 'true' : 'false');
            });
        }

        const hpp = document.getElementById('hud-panels-popover');
        if (hpp && !hpp._yasdPopBound) {
            hpp._yasdPopBound = true;
            hpp.addEventListener('beforetoggle', (e) => {
                if (e.newState === 'open') {
                    positionPopoverFallback(hpp, e.source || document.getElementById('btn-hud-panels'));
                }
            });
            hpp.addEventListener('toggle', (e) => {
                const btn = document.getElementById('btn-hud-panels');
                if (btn) btn.setAttribute('aria-expanded', e.newState === 'open' ? 'true' : 'false');
            });
        }
    }

    /**
     * Caches inactive tabs via content-visibility: hidden + inert + aria-hidden.
     */
    function activateCachedTab(panels, activeIdx, opts = {}) {
        if (!panels || typeof panels.length !== 'number') return;
        for (let i = 0; i < panels.length; i++) {
            const p = panels[i];
            if (!p) continue;
            const on = (i === activeIdx);
            p.classList.toggle('active', on);
            p.classList.toggle('tab-cached-inactive', !on);
            p.setAttribute('aria-hidden', on ? 'false' : 'true');
            if (on) {
                p.removeAttribute('inert');
                p.removeAttribute('hidden');
                p.setAttribute('tabindex', '0');
            } else {
                p.setAttribute('inert', '');
                p.removeAttribute('tabindex');
                if (opts.untilFound) p.setAttribute('hidden', 'until-found');
            }
        }
        if (opts.focusActive && panels[activeIdx] && typeof panels[activeIdx].focus === 'function') {
            try { panels[activeIdx].focus({ preventScroll: true }); } catch (_) {}
        }
    }

    /**
     * Progressive-enhancement View Transitions wrapper gated on reduced-motion & re-entrancy.
     */
    function runViewTransition(updateFn, opts = {}) {
        if (typeof updateFn !== 'function') return null;
        const reduced = typeof document !== 'undefined' && (
            document.documentElement?.classList?.contains('yasd-reduced-motion') ||
            (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        );
        if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function' || reduced || _vtActive) {
            updateFn();
            if (opts.focusTarget && typeof opts.focusTarget.focus === 'function') {
                try { opts.focusTarget.focus({ preventScroll: true }); } catch (_) {}
            }
            if (typeof opts.onFinished === 'function') opts.onFinished();
            return null;
        }
        _vtActive = true;
        let vt = null;
        try {
            vt = document.startViewTransition(() => { updateFn(); });
        } catch (_) {
            _vtActive = false;
            updateFn();
            return null;
        }
        Promise.resolve(vt && vt.finished).catch(() => {}).finally(() => {
            _vtActive = false;
            if (opts.focusTarget && typeof opts.focusTarget.focus === 'function') {
                try { opts.focusTarget.focus({ preventScroll: true }); } catch (_) {}
            }
            if (typeof opts.onFinished === 'function') opts.onFinished();
        });
        return vt;
    }

    /**
     * Handles L3/R3/LB/RB extended gamepad actions outside core gamepad.js LOC budget.
     */
    function handleExtendedGamepadIntent(intent, ctx = {}) {
        if (!intent || typeof window === 'undefined') return false;
        const app = window.__app || {};
        const sheet = window.ItemSheet;
        if (intent.id === 'toggle_run' && app.input && typeof app.input.toggleDpadRunMode === 'function') {
            app.input.toggleDpadRunMode();
            return true;
        }
        if (intent.id === 'camera_reset') {
            if (ctx.diagonalLock && app.input && typeof app.input.toggleAutoExplore === 'function') {
                app.input.toggleAutoExplore();
                return true;
            }
            if (app.dungeon) {
                if (typeof app.dungeon.resetPitch === 'function') app.dungeon.resetPitch();
                else if (typeof app.dungeon.pitch === 'number') { app.dungeon.pitch = 0; app.dungeon.syncCamera?.(); }
                app.input?.syncCompass?.();
            }
            return true;
        }
        if (intent.id === 'target_prev' || intent.id === 'target_next') {
            if (sheet && typeof sheet.isOpen === 'function' && sheet.isOpen() && typeof document !== 'undefined') {
                const tabs = Array.from(document.querySelectorAll('#item-sheet .item-sheet-tab'));
                if (tabs.length > 0) {
                    const cur = Math.max(0, tabs.findIndex((t) => t.classList.contains('active')));
                    const delta = intent.id === 'target_prev' ? -1 : 1;
                    tabs[(cur + delta + tabs.length) % tabs.length]?.click();
                    return true;
                }
            }
            if (app.input && typeof app.input.isDirectionalTargeting === 'function' && !app.input.isDirectionalTargeting() && app.dungeon && typeof app.dungeon.turn === 'function') {
                app.dungeon.turn(intent.id === 'target_prev' ? -1 : 1);
                app.input?.syncCompass?.();
                return true;
            }
        }
        return false;
    }

    function init() {
        if (_initialized) return;
        _initialized = true;
        initDialogs();
        initPopovers();
        initCommandFallback();
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
        else init();
    }

    return {
        NATIVE_DIALOG_IDS,
        VI_DEFAULT_REALMS,
        AUDIO_TRIGGER_ANCHORS,
        init,
        initDialogs,
        initPopovers,
        initCommandFallback,
        openDialog,
        closeDialog,
        openPopover,
        positionPopoverFallback,
        activateCachedTab,
        runViewTransition,
        populateActionMorePopover,
        resolveViKeyDir,
        isViDefaultRealm,
        handleExtendedGamepadIntent
    };
}));
