/**
 * settings-modal.js — Unified Native <dialog> Settings Modal (#yasd-settings-dialog)
 * Exposes Graphics Tier, HUD Scale, Handheld Mode, Subterranean Room Tone,
 * Grimoire Mode, and Reduced Motion with persistent localStorage backing.
 * Uses distinct IDs (#yasd-settings-dialog / #btn-open-settings), zero Chronicle ID collisions.
 * Contract: Pure UMD module, 100% IP-clean (IP-CLEAN-01).
 */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.YasdSettingsModal = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function applyCrtOptics(enabled) {
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.classList.toggle('yasd-crt-optics-off', !enabled);
        }
        try { localStorage.setItem('yasd3d_crt_optics', enabled ? 'on' : 'off'); } catch (_) {}
        const term = typeof window !== 'undefined' ? (window.__app?.terminal || window.terminal) : null;
        if (term && typeof term.render === 'function' && term.lastTermData) {
            try { term.render(term.lastTermData); } catch (_) {}
        }
    }

    function applyReducedMotion(enabled) {
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.classList.toggle('yasd-reduced-motion', Boolean(enabled));
        }
        try { localStorage.setItem('yasd3d_reduced_motion', enabled ? 'on' : 'off'); } catch (_) {}
    }

    function applyGraphicsTier(tier) {
        try {
            if (!tier || tier === 'auto') localStorage.removeItem('yasd_gpu_override');
            else localStorage.setItem('yasd_gpu_override', tier);
        } catch (_) {}
        if (typeof DeviceProfile !== 'undefined' && typeof DeviceProfile.detectGpuProfile === 'function') {
            try { DeviceProfile.detectGpuProfile(); } catch (_) {}
        }
        const d3d = typeof window !== 'undefined' ? (window.__app?.dungeon || window.dungeon) : null;
        if (d3d && typeof d3d.resize === 'function') {
            try {
                if (typeof DeviceProfile !== 'undefined' && typeof DeviceProfile.getRenderBudget === 'function') {
                    d3d.renderBudget = DeviceProfile.getRenderBudget();
                }
                d3d.resize();
            } catch (_) {}
        }
    }

    function findVisibleAudioTrigger() {
        const ids = ['btn-sound-config', 'btn-menu-audio-settings', 'btn-global-audio-config', 'btn-term-audio-config', 'btn-sanctum-audio-config'];
        for (const id of ids) {
            const el = document.getElementById(id);
            if (!el || typeof el.getBoundingClientRect !== 'function') continue;
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) return el;
        }
        return null;
    }

    function syncAudioControls(dlg) {
        const d = dlg || document.getElementById('yasd-settings-dialog');
        if (!d) return;
        const audio = typeof window !== 'undefined' ? window.__app?.audio : null;
        const isMuted = Boolean(audio && typeof audio.isMuted === 'function' && audio.isMuted());
        const masterPct = audio && typeof audio.getMasterVolume === 'function' ? Math.round(audio.getMasterVolume() * 100) : 75;
        const musicPct = audio && typeof audio.getMusicVolume === 'function' ? Math.round(audio.getMusicVolume() * 100) : 85;
        const sfxPct = audio && typeof audio.getSfxVolume === 'function' ? Math.round(audio.getSfxVolume() * 100) : 100;

        const updateRange = (inputSel, labelSel, pct, mutedFlag) => {
            const inp = d.querySelector(inputSel);
            const lbl = d.querySelector(labelSel);
            if (inp && document.activeElement !== inp) inp.value = String(pct);
            if (lbl) lbl.textContent = mutedFlag ? 'Muted' : `${pct}%`;
        };
        updateRange('#yasd-set-vol', '#yasd-set-vol-val', masterPct, isMuted);
        updateRange('#yasd-set-music', '#yasd-set-music-val', musicPct, isMuted);
        updateRange('#yasd-set-sfx', '#yasd-set-sfx-val', sfxPct, isMuted);

        const muteBtn = d.querySelector('#yasd-set-audio-mute');
        if (muteBtn) {
            muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
            muteBtn.textContent = isMuted ? 'Audio: Muted' : 'Audio: On';
            muteBtn.classList.toggle('muted', isMuted);
        }
    }

    function ensureDialog() {
        if (typeof document === 'undefined' || !document.body) return null;
        let dlg = document.getElementById('yasd-settings-dialog');
        if (dlg) return dlg;

        dlg = document.createElement('dialog');
        dlg.id = 'yasd-settings-dialog';
        dlg.className = 'yasd-modal-dialog yasd-settings-dialog';
        dlg.setAttribute('closedby', 'any');
        dlg.setAttribute('aria-label', 'YASD 3D Visual, Audio and Interface Settings');
        dlg.innerHTML = [
            '<div class="yasd-settings-shell">',
            '  <div class="yasd-settings-hdr">',
            '    <h3><svg class="menu-svg" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.4"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/></svg> Graphics, Audio &amp; Interface Settings</h3>',
            '    <button type="button" id="yasd-set-close" class="icon-btn" aria-label="Close Settings"><svg class="menu-svg" aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button>',
            '  </div>',
            '  <div class="yasd-set-audio-group">',
            '    <div class="yasd-set-audio-hdr">',
            '      <span class="yasd-set-audio-hdr-title"><svg class="menu-svg" aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="3,6 6,6 9.5,3 9.5,13 6,10 3,10" fill="currentColor" fill-opacity="0.18"/><path d="M11.5 5.5a3.5 3.5 0 010 5M13.2 4a5.5 5.5 0 010 8"/></svg> Audio Quick Controls</span>',
            '    </div>',
            '    <label class="yasd-set-row"><span>Master (<strong id="yasd-set-vol-val">75%</strong>)</span><input type="range" id="yasd-set-vol" class="yasd-set-range" min="0" max="100" step="1" value="75"></label>',
            '    <label class="yasd-set-row"><span>Music (<strong id="yasd-set-music-val">85%</strong>)</span><input type="range" id="yasd-set-music" class="yasd-set-range" min="0" max="100" step="1" value="85"></label>',
            '    <label class="yasd-set-row"><span>SFX (<strong id="yasd-set-sfx-val">100%</strong>)</span><input type="range" id="yasd-set-sfx" class="yasd-set-range" min="0" max="100" step="1" value="100"></label>',
            '    <div class="yasd-set-audio-actions">',
            '      <button type="button" id="yasd-set-audio-mute" class="yasd-set-audio-btn" aria-pressed="false">Audio: On</button>',
            '      <button type="button" id="yasd-set-open-jukebox" class="yasd-set-audio-btn">Open Full Audio &amp; Jukebox</button>',
            '    </div>',
            '  </div>',
            '  <div class="yasd-settings-grid">',
            '    <label class="yasd-set-row"><span>3D Render Budget</span><select id="yasd-set-gfx"><option value="auto">Auto-Detect GPU</option><option value="mobile-saver">Mobile Saver (Max Battery)</option><option value="integrated">Integrated / Tablet</option><option value="performance">Performance (High)</option><option value="ultra">Ultra Quality</option></select></label>',
            '    <label class="yasd-set-row"><span>HUD Scale (<strong id="yasd-set-scale-val">100%</strong>)</span><input type="range" id="yasd-set-scale" min="85" max="125" step="5" value="100"></label>',
            '    <label class="yasd-set-row"><span>Handheld Touch Layout</span><select id="yasd-set-handheld"><option value="auto">Auto (Touch Phone)</option><option value="on">Force Handheld</option><option value="off">Force Desktop</option></select></label>',
            '    <label class="yasd-set-row"><span>Grimoire Card Deck [F10]</span><select id="yasd-set-grimoire"><option value="classic">Classic Terminal</option><option value="hybrid">Split Cards + Terminal</option><option value="cards">Full Cards Deck</option></select></label>',
            '    <label class="yasd-set-row"><span>Prompt &amp; Menu Style</span><select id="yasd-set-prompt-style"><option value="3d">3D Sanctum &amp; Prompt Overlays</option><option value="classic">Classic 80x24 CRT Menus</option></select></label>',
            '    <label class="yasd-set-row yasd-set-check"><span>Classic CRT Phosphor Optics (Scanlines &amp; Glass)</span><input type="checkbox" id="yasd-set-crt-optics" checked></label>',
            '    <label class="yasd-set-row yasd-set-check"><span>Camera-Relative Vi-Keys (HJKL / YUBN) [Alt+V]</span><input type="checkbox" id="yasd-set-vikeys"></label>',
            '    <label class="yasd-set-row yasd-set-check"><span>Auto-Pick Up Clicked Items (Global)</span><input type="checkbox" id="yasd-set-click-pickup" checked></label>',
            '    <label class="yasd-set-row yasd-set-check"><span>Subterranean Room-Tone Ambience</span><input type="checkbox" id="yasd-set-roomtone" checked></label>',
            '    <label class="yasd-set-row yasd-set-heng-only"><span>Hengband Language [Alt+L]</span><select id="yasd-set-heng-lang"><option value="en">English (Localized)</option><option value="bilingual">Bilingual Study (EN + 日本語)</option><option value="jp">日本語 (Native Kanji)</option></select></label>',
            '    <label class="yasd-set-row yasd-set-heng-only"><span>Hengband Narrator Voice</span><select id="yasd-set-narrator-lang"><option value="auto">Auto (Follow Language)</option><option value="en">English Chronicler</option><option value="jp">Japanese Chronicler (日本語)</option></select></label>',
            '    <label class="yasd-set-row yasd-set-check"><span>Reduced Motion &amp; Transitions</span><input type="checkbox" id="yasd-set-motion"></label>',
            '  </div>',
            '  <div class="yasd-settings-ftr">',
            '    <button type="button" id="yasd-set-done" class="btn-gold">Done</button>',
            '  </div>',
            '</div>'
        ].join('\n');
        document.body.appendChild(dlg);

        const closeFn = () => close();
        dlg.querySelector('#yasd-set-close')?.addEventListener('click', closeFn);
        dlg.querySelector('#yasd-set-done')?.addEventListener('click', closeFn);
        dlg.addEventListener('click', (ev) => {
            if (ev.target !== dlg) return;
            const r = dlg.getBoundingClientRect();
            if (ev.clientY < r.top || ev.clientY > r.top + r.height || ev.clientX < r.left || ev.clientX > r.left + r.width) close();
        });
        dlg.addEventListener('close', () => {
            const invoker = _lastInvoker;
            _lastInvoker = null;
            const shouldRestore = _restoreFocusOnClose;
            _restoreFocusOnClose = true;
            if (shouldRestore && invoker && typeof invoker.focus === 'function') {
                try { invoker.focus(); } catch (_) {}
            }
        });

        dlg.querySelector('#yasd-set-vol')?.addEventListener('input', (e) => {
            const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
            const audio = window.__app?.audio;
            if (audio) {
                audio.unlock?.();
                audio.setMasterVolume?.(pct / 100);
                if (pct > 0 && audio.isMuted?.()) audio.setMute?.(false);
            }
            window.__app?.syncAudioUI?.();
            syncAudioControls(dlg);
        });
        dlg.querySelector('#yasd-set-music')?.addEventListener('input', (e) => {
            const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
            const audio = window.__app?.audio;
            if (audio) {
                audio.unlock?.(true);
                audio.setMusicVolume?.(pct / 100);
                if (pct > 0 && audio.isMuted?.()) audio.setMute?.(false);
            }
            window.__app?.syncAudioUI?.();
            syncAudioControls(dlg);
        });
        dlg.querySelector('#yasd-set-sfx')?.addEventListener('input', (e) => {
            const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
            const audio = window.__app?.audio;
            if (audio) {
                audio.unlock?.();
                audio.setSfxVolume?.(pct / 100);
            }
            window.__app?.syncAudioUI?.();
            syncAudioControls(dlg);
        });
        dlg.querySelector('#yasd-set-audio-mute')?.addEventListener('click', () => {
            const audio = window.__app?.audio;
            if (audio) {
                audio.unlock?.();
                audio.toggleMute?.();
            }
            window.__app?.syncAudioUI?.();
            syncAudioControls(dlg);
        });
        dlg.querySelector('#yasd-set-open-jukebox')?.addEventListener('click', (e) => {
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            window.__app?.audio?.unlock?.();
            close({ restoreFocus: false });
            const qvp = document.getElementById('quick-volume-popover');
            if (!qvp) return;
            const visibleTrigger = findVisibleAudioTrigger();
            const wp = window.YasdWebPrimitives || window.YasdPrimitives;
            if (wp && typeof wp.openPopover === 'function') {
                wp.openPopover(qvp, visibleTrigger);
                if (!visibleTrigger && typeof wp.positionPopoverFallback === 'function') {
                    wp.positionPopoverFallback(qvp, null, true);
                }
            } else {
                qvp.classList.remove('hidden');
                if (typeof qvp.showPopover === 'function') {
                    try { qvp.showPopover({ source: visibleTrigger || undefined }); } catch (_) {
                        try { qvp.showPopover(); } catch (_) {}
                    }
                }
                if (wp && typeof wp.positionPopoverFallback === 'function') {
                    wp.positionPopoverFallback(qvp, visibleTrigger, !visibleTrigger);
                }
            }
        });
        document.addEventListener('input', (e) => {
            if (dlg.open && e.target?.id && /^(volume|global-volume|global-music|popover-volume|popover-music|popover-sfx)-slider$/.test(e.target.id)) {
                syncAudioControls(dlg);
            }
        });
        document.addEventListener('click', (e) => {
            if (dlg.open && e.target?.closest?.('#btn-sound, #btn-global-sound, #btn-popover-mute, .vol-preset-btn')) {
                setTimeout(() => syncAudioControls(dlg), 0);
            }
        });

        dlg.querySelector('#yasd-set-gfx')?.addEventListener('change', (e) => applyGraphicsTier(e.target.value));
        dlg.querySelector('#yasd-set-scale')?.addEventListener('input', (e) => {
            const pct = Number(e.target.value) || 100;
            const dec = Math.max(0.85, Math.min(1.25, Math.round((pct / 100) * 20) / 20));
            const lbl = dlg.querySelector('#yasd-set-scale-val');
            if (lbl) lbl.textContent = pct + '%';
            const hudSlider = document.getElementById('hud-scale-range');
            if (hudSlider) {
                hudSlider.value = String(dec);
                hudSlider.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
                document.documentElement.style.setProperty('--hud-scale', String(dec));
                try {
                    localStorage.setItem('yasd_hud_scale', String(dec));
                    localStorage.setItem('angband3d_hud_scale', String(dec));
                } catch (_) {}
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(() => {
                        if (typeof window.__syncMsgDockBottom === 'function') window.__syncMsgDockBottom();
                        if (typeof window.__clampFloatingWindows === 'function') window.__clampFloatingWindows();
                    });
                }
            }
        });
        dlg.querySelector('#yasd-set-handheld')?.addEventListener('change', (e) => {
            if (typeof DeviceProfile !== 'undefined' && typeof DeviceProfile.setHandheldOverride === 'function') {
                DeviceProfile.setHandheldOverride(e.target.value);
            }
        });
        dlg.querySelector('#yasd-set-grimoire')?.addEventListener('change', (e) => {
            const mode = e.target.value;
            try { localStorage.setItem('yasd3d_grimoire_mode', mode); } catch (_) {}
            if (window.RealmGrimoireDeck && typeof window.RealmGrimoireDeck.setMode === 'function') {
                window.RealmGrimoireDeck.setMode(mode, { userToggle: true });
            }
        });
        dlg.querySelector('#yasd-set-prompt-style')?.addEventListener('change', (e) => {
            const use3d = e.target.value !== 'classic';
            if (typeof window.__setYasdFlag === 'function') {
                window.__setYasdFlag('PROMPT_MIRROR_3D', use3d);
                window.__setYasdFlag('SANCTUM_UI_V1', use3d);
                window.__setYasdFlag('MERCHANT_OVERLAY_3D', use3d);
            }
            if (!use3d) {
                if (window.PromptMirror && typeof window.PromptMirror.hide === 'function') window.PromptMirror.hide();
                if (window.SanctumUI && typeof window.SanctumUI.hide === 'function') window.SanctumUI.hide();
                if (window.SanctumMerchant && typeof window.SanctumMerchant.hide === 'function') window.SanctumMerchant.hide();
                if (window.MerchantOverlay3D && typeof window.MerchantOverlay3D.hide === 'function') window.MerchantOverlay3D.hide();
            }
        });
        dlg.querySelector('#yasd-set-vikeys')?.addEventListener('change', (e) => {
            const val = e.target.checked ? 'on' : 'off';
            try { localStorage.setItem('angband3d_vi_keys', val); } catch (_) {}
            if (window.__app?.input) window.__app.input.viKeyMode = val;
        });
        dlg.querySelector('#yasd-set-click-pickup')?.addEventListener('change', (e) => {
            const on = Boolean(e.target.checked);
            try { localStorage.setItem('angband3d_click_auto_pickup', on ? 'true' : 'false'); } catch (_) {}
            if (window.__app?.input) window.__app.input.autoPickupOnClick = on;
        });
        dlg.querySelector('#yasd-set-roomtone')?.addEventListener('change', (e) => {
            if (window.AudioAmbience && typeof window.AudioAmbience.setEnabled === 'function') {
                window.AudioAmbience.setEnabled(Boolean(e.target.checked), window.__app?.audio);
            }
        });
        dlg.querySelector('#yasd-set-crt-optics')?.addEventListener('change', (e) => applyCrtOptics(Boolean(e.target.checked)));
        dlg.querySelector('#yasd-set-heng-lang')?.addEventListener('change', (e) => {
            const val = e.target.value || 'en';
            if (window.__app && typeof window.__app.setLanguageMode === 'function') {
                window.__app.setLanguageMode(val, { allowAnyRealm: true });
            } else if (window.LocaleSpine && typeof window.LocaleSpine.setMode === 'function') {
                window.LocaleSpine.setMode(val, { realm: 'hengband', forcePersist: true });
            }
        });
        dlg.querySelector('#yasd-set-narrator-lang')?.addEventListener('change', (e) => {
            const val = e.target.value || 'auto';
            if (window.LocaleSpine && typeof window.LocaleSpine.setNarratorOverride === 'function') {
                window.LocaleSpine.setNarratorOverride(val === 'auto' ? null : val);
            }
        });
        dlg.querySelector('#yasd-set-motion')?.addEventListener('change', (e) => applyReducedMotion(Boolean(e.target.checked)));

        return dlg;
    }

    function syncControls(dlg) {
        const d = dlg || document.getElementById('yasd-settings-dialog');
        if (!d) return;
        let gpu = 'auto', scale = 100, grim = 'classic', motion = false, viPref = null;
        try {
            gpu = localStorage.getItem('yasd_gpu_override') || 'auto';
            const rawScale = parseFloat(localStorage.getItem('yasd_hud_scale') || localStorage.getItem('angband3d_hud_scale') || '1');
            scale = Number.isFinite(rawScale) ? (rawScale <= 5 ? Math.round(rawScale * 100) : Math.round(rawScale)) : 100;
            grim = localStorage.getItem('yasd3d_grimoire_mode') || (window.RealmGrimoireDeck?.mode || 'classic');
            motion = localStorage.getItem('yasd3d_reduced_motion') === 'on';
            viPref = localStorage.getItem('angband3d_vi_keys');
        } catch (_) {}
        const gfxEl = d.querySelector('#yasd-set-gfx'); if (gfxEl) gfxEl.value = gpu;
        const scEl = d.querySelector('#yasd-set-scale'); if (scEl) scEl.value = String(scale);
        const scLbl = d.querySelector('#yasd-set-scale-val'); if (scLbl) scLbl.textContent = scale + '%';
        const hhEl = d.querySelector('#yasd-set-handheld');
        if (hhEl && typeof DeviceProfile !== 'undefined' && DeviceProfile.getHandheldOverride) {
            hhEl.value = DeviceProfile.getHandheldOverride();
        }
        const grEl = d.querySelector('#yasd-set-grimoire'); if (grEl) grEl.value = grim;
        const pmEl = d.querySelector('#yasd-set-prompt-style'); if (pmEl) pmEl.value = (window.YASD_FLAGS && (window.YASD_FLAGS.PROMPT_MIRROR_3D === false || window.YASD_FLAGS.SANCTUM_UI_V1 === false)) ? 'classic' : '3d';
        const vkEl = d.querySelector('#yasd-set-vikeys');
        if (vkEl) {
            const r = window.__app?.getActiveRealm?.() || 'angband';
            vkEl.checked = viPref === 'on' || (viPref !== 'off' && Boolean(window.YasdPrimitives?.isViDefaultRealm?.(r)));
        }
        const cpEl = d.querySelector('#yasd-set-click-pickup');
        if (cpEl) {
            let clickPickup = true;
            try { clickPickup = localStorage.getItem('angband3d_click_auto_pickup') !== 'false'; } catch (_) {}
            cpEl.checked = clickPickup;
        }
        const rtEl = d.querySelector('#yasd-set-roomtone');
        if (rtEl) rtEl.checked = !(window.AudioAmbience && typeof window.AudioAmbience.isEnabled === 'function' && !window.AudioAmbience.isEnabled());
        const crtEl = d.querySelector('#yasd-set-crt-optics');
        if (crtEl) {
            let crtOn = true;
            try { crtOn = localStorage.getItem('yasd3d_crt_optics') !== 'off'; } catch (_) {}
            crtEl.checked = crtOn;
        }
        const activeR = (window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : window.activeRealm) || 'angband';
        const isHeng = activeR === 'hengband';
        d.querySelectorAll('.yasd-set-heng-only').forEach((row) => {
            row.style.display = isHeng ? '' : 'none';
        });
        const hlEl = d.querySelector('#yasd-set-heng-lang');
        if (hlEl) {
            let hl = 'en';
            try {
                hl = (window.__app && typeof window.__app.getLanguageMode === 'function' ? window.__app.getLanguageMode() : null) ||
                    localStorage.getItem('angband3d_lang_mode') ||
                    localStorage.getItem('hengband_lang') ||
                    'en';
            } catch (_) {}
            hlEl.value = (hl === 'jp' || hl === 'bilingual') ? hl : 'en';
        }
        const nlEl = d.querySelector('#yasd-set-narrator-lang');
        if (nlEl) {
            let nl = 'auto';
            try { nl = localStorage.getItem('angband3d_narrator_lang_override') || 'auto'; } catch (_) {}
            nlEl.value = (nl === 'en' || nl === 'jp') ? nl : 'auto';
        }
        const moEl = d.querySelector('#yasd-set-motion'); if (moEl) moEl.checked = motion;
        syncAudioControls(d);
    }

    let _lastInvoker = null;
    let _restoreFocusOnClose = true;
    function open(invoker) {
        const dlg = ensureDialog();
        if (!dlg) return false;
        _lastInvoker = invoker || document.activeElement || null;
        _restoreFocusOnClose = true;
        syncControls(dlg);
        if (!dlg.open) {
            if (typeof dlg.showModal === 'function') dlg.showModal();
            else dlg.setAttribute('open', '');
        }
        return true;
    }

    function close(opts) {
        const dlg = document.getElementById('yasd-settings-dialog');
        if (!dlg) return;
        const restoreFocus = !opts || opts.restoreFocus !== false;
        _restoreFocusOnClose = restoreFocus;
        if (dlg.open && typeof dlg.close === 'function') {
            dlg.close();
        } else {
            dlg.removeAttribute('open');
            const invoker = _lastInvoker;
            _lastInvoker = null;
            _restoreFocusOnClose = true;
            if (restoreFocus && invoker && typeof invoker.focus === 'function') {
                try { invoker.focus(); } catch (_) {}
            }
        }
    }

    if (typeof document !== 'undefined') {
        const bindSettingsUi = () => {
            try {
                if (localStorage.getItem('yasd3d_reduced_motion') === 'on') applyReducedMotion(true);
                if (localStorage.getItem('yasd3d_crt_optics') === 'off') applyCrtOptics(false);
            } catch (_) {}
            for (const id of ['btn-open-settings', 'btn-menu-settings']) {
                const btn = document.getElementById(id);
                if (btn) btn.addEventListener('click', (e) => { if (e) e.preventDefault(); open(btn); });
            }
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindSettingsUi, { once: true });
        else bindSettingsUi();
    }

    return { open, close, syncControls };
});
