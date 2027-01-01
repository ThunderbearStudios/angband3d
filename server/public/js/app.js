/**
 * Angband3D Web Application Coordinator
 * Boots all subsystems, orchestrates view routing, and binds network stream to 3D scene.
 */
window.__assetUrl = window.__assetUrl || function (u) {
    if (!u || typeof u !== 'string' || u.startsWith('data:') || u.startsWith('blob:') || u.includes('?v=') || u.includes('&v=')) return u;
    return u + (u.includes('?') ? '&v=' : '?v=') + (window.APP_VERSION || '12.0.4');
};

(function __yasdInitAppOnDomReady() {
function __initApp() {
    // Pure screen classifier (js/screen-context.js, WS2). Loaded before app.js in index.html.
    // Fail loudly if missing: a silent fallback would reintroduce divergent heuristic copies.
    const SC = window.ScreenContext;
    if (!SC) console.error('[App] ScreenContext missing: js/screen-context.js failed to load');
    const loadingOverlay = document.getElementById('loading-overlay');
    const terminalContainer = document.getElementById('terminal-container');

    // =========================================================================
    // Service Worker & PWA Update UX (WS10.1 / G-E)
    // =========================================================================
    function showUpdateToast() {
        let toast = document.getElementById('sw-update-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'sw-update-toast';
            toast.className = 'realm-toast sw-update-toast';
            toast.style.cursor = 'pointer';
            toast.style.pointerEvents = 'auto';
            toast.style.zIndex = '100000';
            toast.addEventListener('click', () => {
                window.location.reload();
            });
            document.body.appendChild(toast);
        }
        // G-E rule: textContent used, never auto-reload mid-game
        toast.textContent = 'New version available! Tap here to reload.';
        toast.classList.add('show');
    }

    // Register PWA Service Worker for home-screen installation & offline shell caching
    // # ROOT-CAUSE: Suppress false-positive controllerchange SW reload toast during initial boot, on localhost, or while on Splash/Main Menu so startup is never nagged by a redundant reload banner.
    if ('serviceWorker' in navigator) {
        const bootStartMs = performance.now();
        let hasController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!hasController) {
                hasController = true;
                return;
            }
            const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
            if (isLocal || (performance.now() - bootStartMs < 15000)) {
                return;
            }
            if (typeof appState === 'string' && (appState === 'splash' || appState === 'mainMenu')) {
                return;
            }
            showUpdateToast();
        });
        const registerSwDeferred = () => {
            navigator.serviceWorker.register('/sw.js').catch((err) => {
                console.warn('[SW] Registration failed:', err);
            });
        };
        if (document.readyState === 'complete') {
            registerSwDeferred();
        } else {
            window.addEventListener('load', registerSwDeferred, { once: true });
        }
    }

    // 1. Initialize Subsystems
    const audio = new SoundEngine();

    // Platform Auto-Detection:
    // - Standalone Native Desktop (Windows/Linux) & Android APK: runs offline with bundled engine (or connects to cloud on request).
    // - Web Browser (yasd3d.com): ALWAYS connects directly to the Cloud Realm WebSocket daemon!
    const isStandaloneApp = () => {
        return window.Capacitor !== undefined ||
               location.protocol === 'capacitor:' ||
               window.isNativeAndroidApp === true ||
               (window.location.href.startsWith('http://localhost') && navigator.userAgent.includes('Android') && !window.location.port) ||
               location.hostname === 'angband3d.local' ||
               (window.chrome && window.chrome.webview !== undefined);
    };

    // Cross-Client External URL Dispatcher:
    // Guarantees all non-web standalone clients (Desktop Windows WebView2, Android APK)
    // shell out to the default system browser instead of navigating within the game container.
    function openExternalUrl(url) {
        if (!url) return;
        let parsed;
        try {
            parsed = new URL(String(url), window.location.href);
        } catch (_) {
            return;
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
        const safeUrl = parsed.href;
        try {
            // 1. Standalone WebView2 Desktop: post message to host process
            if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
                window.chrome.webview.postMessage({ type: 'openExternal', url: safeUrl });
                return;
            }
            // 2. Capacitor Android / iOS App: use InAppBrowser / Browser plugin
            if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
                window.Capacitor.Plugins.Browser.open({ url: safeUrl });
                return;
            }
            // 3. Standard web / browser: window.open in new tab
            const win = window.open(safeUrl, '_blank', 'noopener,noreferrer');
            if (!win || win.closed || typeof win.closed === 'undefined') {
                window.location.href = safeUrl;
            }
        } catch (_) {
            window.location.href = safeUrl;
        }
    }
    window.openExternalUrl = openExternalUrl;

    const isApk = isStandaloneApp();
    if (isApk && typeof document !== 'undefined') {
        if (document.body) {
            document.body.classList.add('is-standalone');
        } else {
            document.addEventListener('DOMContentLoaded', () => document.body?.classList.add('is-standalone'));
        }
    }
    // Hybrid Local-First Engine Routing (WS82 Pillar 7):
    // Browser-supported realms (angband WASM + 5 arcade worker cartridges) run at 0ms in-browser by default
    // with Dual-Vault Cloud Sync & 3.5s automatic Cloud fallback; native C/C++ variants (silq, fcb, hengband) use Cloud.
    const isOfflineBoot = (typeof navigator !== 'undefined' && navigator.onLine === false);
    const _bootParams = new URLSearchParams(window.location.search);
    const _bootEngine = (_bootParams.get('engine') || '').toLowerCase();
    if (_bootEngine === 'cloud') window.__forceCloudEngine = true;
    else if (_bootEngine === 'local') window.__forceCloudEngine = false;
    const _bootSeed = (_bootParams.get('seed') || '').trim();
    if (_bootSeed) window.__bootSeed = _bootSeed;
    try { localStorage.removeItem('angband_engine_mode'); } catch (_) {}

    function resolvePreferredEngineMode(realmKey) {
        const rk = String(realmKey || 'angband').toLowerCase();
        const canRunLocal = Boolean(window.LocalGameBridge && typeof window.LocalGameBridge.supportsRealm === 'function' && window.LocalGameBridge.supportsRealm(rk));
        if (isApk) return canRunLocal ? 'local' : 'cloud';
        const offlineNow = (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (offlineNow) return canRunLocal ? 'local' : 'cloud';
        if (window.__forceCloudEngine === true) return 'cloud';
        try {
            const pref = localStorage.getItem('yasd3d_engine_mode_v2');
            if (pref === 'cloud') return 'cloud';
            if (pref === 'local' && canRunLocal) return 'local';
        } catch (_) {}
        return canRunLocal ? 'local' : 'cloud';
    }
    let engineMode = isApk ? 'local' : (isOfflineBoot ? 'local' : 'cloud');

    // =========================================================================
    // Multi-Realm Architecture & State (v8.9.3+)
    // Hoisted before subsystem instantiation to guard against TDZ ReferenceErrors
    // =========================================================================
    const REALM_DATA = {
        angband: {
            name: 'Vanilla Angband 4.2.6',
            shortName: 'Angband 4.2.6',
            tagline: 'The Classic Tolkien Descent',
            desc: 'The purest, bit-for-bit roguelike dungeon crawl. 100 dungeon levels descending into the iron fortress of Angband to overthrow Morgoth, Lord of Darkness.',
            voiceAccent: 'Old British Scholar',
            lorekeeper: 'Eldritch Lorekeeper of the West'
        },
        frogcomposband: {
            name: 'FrogComposBand',
            shortName: 'FrogComposBand',
            tagline: 'Wilderness Overland & Unlimited Monster Races',
            desc: 'Over 50 diverse classes, procedural overland wilderness, monster races (Dragons, Ringwraiths, Angels), and endless high-fantasy chaos.',
            voiceAccent: 'Mythic Bard (Rich neutral epic)',
            lorekeeper: 'The Wandering Skald of Wilderland'
        },
        hengband: {
            name: 'Hengband 3.0+',
            shortName: 'Hengband 3.0+',
            tagline: 'Eastern Mythos & Amberite Chronicles',
            desc: 'Inspired by Zelazny\'s Amber and Japanese folklore. Unique magic realms, quest towers, mythical deities, and legendary samurai combat.',
            voiceAccent: 'Eastern Mystic (Refined chronicle)',
            lorekeeper: 'Chronicle of the Celestial Courts'
        },
        silq: {
            name: 'Sil-Q 1.5+',
            shortName: 'Sil-Q 1.5+',
            tagline: 'First Age Stealth & The Crown Heist',
            desc: 'Tactical stealth roguelike in the First Age. Sing songs of power, avoid deadly Balrogs in the shadows, and pry a Silmaril from Morgoth\'s crown.',
            voiceAccent: 'Elven Skald (Melodic northern)',
            lorekeeper: 'Keeper of the Lay of Leithian'
        },
        nethack: {
            name: 'NetHack 3.6.7',
            shortName: 'NetHack 3.6.7',
            tagline: 'The Mazes of Menace & Amulet of Yendor',
            desc: 'Descend through the Dungeons of Doom, Gnomish Mines, Sokoban, and Gehennom. Test item beatitude at high altars and claim the Amulet of Yendor.',
            voiceAccent: 'Oracle of Delphi (Archival sage)',
            lorekeeper: 'Chronicler of the Mazes of Menace'
        },
        dcss: {
            name: 'Dungeon Crawl Stone Soup',
            shortName: 'DCSS',
            tagline: 'Runes of Zot & The Ecumenical Pantheon',
            desc: 'Worship ancient deities at ecumenical altars, venture into Lair, Orcish Mines, and Vaults to claim 3 Runes of Zot, and ascend with the Orb of Zot.',
            voiceAccent: 'Herald of Zot (Tactical oracle)',
            lorekeeper: 'Archivist of the Ecumenical Temple'
        },
        brogue: {
            name: 'Brogue CE',
            shortName: 'Brogue CE',
            tagline: 'Potions of Strength, Captive Allies & Lumenstones',
            desc: 'Zero experience points — empower your hero through Potions of Strength, Scrolls of Enchantment, liberated dungeon allies, and glowing Lumenstones.',
            voiceAccent: 'Chronicler of the Deep Caverns',
            lorekeeper: 'Keeper of the Bioluminescent Depths'
        },
        rogue: {
            name: 'Classic Rogue 5.4 (1980)',
            shortName: 'Rogue 5.4',
            tagline: 'The 1980 Original Dungeons of Doom',
            desc: 'Where the genre began in 1980. Battle all 26 classic A–Z monsters from Aquators to Dragons, manage your food rations, and retrieve the Amulet of Yendor on Level 26.',
            voiceAccent: '1980s Dungeon Master',
            lorekeeper: 'Master of the Original Dungeons of Doom'
        },
        ryod: {
            name: 'Roll Your Own Dungeon 5.0',
            shortName: 'RYOD Toybox',
            tagline: 'Daily Blitz • 1-Click Adventures • Stackable Wild Twists',
            desc: 'Launch Today\'s Daily Blitz, jump into 6 curated 1-click Adventures, or customize any 3D Arena, Hero or Monster Avatar (Dragon, Beholder, Arch-Lich), and up to 3 Wild Twists.',
            voiceAccent: 'The Grand Architect',
            lorekeeper: 'The Grand Architect'
        }
    };

    const _bootRealm = _bootParams.get('realm');
    let activeRealm = (_bootRealm && (REALM_DATA[_bootRealm] ? _bootRealm : (_bootRealm === 'vanilla' ? 'angband' : null)))
        || localStorage.getItem('angband3d_active_realm')
        || 'angband';
    if (!REALM_DATA[activeRealm]) activeRealm = 'angband';
    engineMode = resolvePreferredEngineMode(activeRealm);

    // Multilingual Language State for Hengband ('en' = English, 'bilingual' = Japanese + English, 'jp' = Pure Kanji/Japanese)
    const _bootLang = _bootParams.get('lang');
    let langMode = (_bootLang && (_bootLang === 'jp' || _bootLang === 'kanji' || _bootLang === 'ja') ? 'jp' : (_bootLang === 'bilingual' ? 'bilingual' : (_bootLang === 'en' ? 'en' : null)))
        || localStorage.getItem('angband3d_lang_mode')
        || localStorage.getItem('hengband_lang')
        || 'en';
    window.__langMode = (activeRealm === 'hengband') ? langMode : 'en';
    window.activeRealm = activeRealm;
    window.__activeRealm = activeRealm;
    if (window.LocaleSpine && typeof window.LocaleSpine.setMode === 'function') {
        window.LocaleSpine.setMode(window.__langMode, { realm: activeRealm, silent: true, persist: activeRealm === 'hengband' && Boolean(_bootLang) });
    }

    window.updateRyodRealmMetadata = (bp) => {
        if (!bp || !REALM_DATA.ryod) return;
        const s = bp.story || {};
        REALM_DATA.ryod.tagline = `${bp.title || 'Custom Forged Realm'} (${bp.goalDepth || 15} Floors • ${bp.mutatorName || 'Standard Rules'})`;
        REALM_DATA.ryod.desc = bp.elderRumor || bp.subtitle || s.premise || REALM_DATA.ryod.desc;
        REALM_DATA.ryod.lorekeeper = bp.chronicler || s.lorekeeperName || 'The Grand Architect';
        if (activeRealm === 'ryod' && typeof updateRealmUI === 'function') {
            try { updateRealmUI(); } catch (_) {}
        }
    };

    if (window.RyodForge && typeof window.RyodForge.initDefaultBlueprint === 'function') {
        window.RyodForge.initDefaultBlueprint();
    }

    function ensureGuideReady() {
        if (window.AdventurerGuide) return Promise.resolve(window.AdventurerGuide);
        if (typeof window.__loadLazyBundle === 'function') {
            return window.__loadLazyBundle('adventurer-guide').then(() => window.AdventurerGuide || null).catch(() => null);
        }
        return Promise.resolve(null);
    }

    function ensureRyodForgeReady() {
        if (window.RyodForge) return Promise.resolve(window.RyodForge);
        if (typeof window.__loadLazyBundle === 'function') {
            return window.__loadLazyBundle('ryod-forge').then(() => {
                if (window.RyodForge && typeof window.RyodForge.initDefaultBlueprint === 'function' && !window.__activeRyodBlueprint) {
                    window.RyodForge.initDefaultBlueprint();
                }
                return window.RyodForge || null;
            }).catch(() => null);
        }
        return Promise.resolve(null);
    }

    function syncDailySeedBadge() {
        const el = document.getElementById('daily-seed-trophy');
        if (!el) return;
        const seed = window.__bootSeed ? String(window.__bootSeed).trim() : '';
        if (seed) {
            el.classList.remove('hidden');
            const svg = el.querySelector('svg');
            el.textContent = '';
            if (svg) el.appendChild(svg);
            el.appendChild(document.createTextNode(` DAILY • ${seed.slice(0, 6)}`));
            el.title = `Daily Seeded Descent Active (Seed: ${seed})`;
        } else {
            el.classList.add('hidden');
        }
    }

    // WS5.1: Lazy Hengband language data loading
    let hengLangPromise = null;
    function loadHengLang() {
        if (hengLangPromise) return hengLangPromise;
        const v = (typeof window !== 'undefined' && window.__ASSET_V)
            ? window.__ASSET_V
            : (document.querySelector('script[src*="app.js"]')?.src.match(/\?v=([^&]+)/)?.[1] || '');
        const addScript = (src) => new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src + (v ? '?v=' + v : '');
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
        });
        hengLangPromise = addScript('/js/heng-dict.js')
            .then(() => addScript('/js/heng/heng-translate.js'))
            .then(() => {
                if (window.HengTranslate && typeof window.HengTranslate.loadAssets === 'function') {
                    return window.HengTranslate.loadAssets();
                }
            })
            .catch((err) => {
                console.warn('[heng] language assets failed; JP passthrough', err);
            });
        return hengLangPromise;
    }
    if (typeof window !== 'undefined') {
        window.loadHengLang = loadHengLang;
    }
    if (activeRealm === 'hengband' && langMode !== 'jp') {
        loadHengLang();
    }

    let network = (engineMode === 'cloud' && window.GameNetwork) ? new GameNetwork() : new LocalGameBridge();
    let dungeon = (typeof Dungeon3D === 'function') ? new Dungeon3D('viewport-canvas', { deferGpuInit: true }) : null;
    let _engine3dLoadPromise = null;
    async function ensureEngine3DReady({ initGpu = true } = {}) {
        if (!dungeon) {
            if (typeof Dungeon3D !== 'function' && typeof window.__loadLazyBundle === 'function') {
                if (!_engine3dLoadPromise) {
                    const useV2Engine = Boolean(window.YASD_FLAGS && window.YASD_FLAGS.RENDERER_THREE_V2);
                    const primaryBundle = useV2Engine ? 'engine3d-v2' : 'engine3d';
                    _engine3dLoadPromise = window.__loadLazyBundle(primaryBundle).catch((err) => {
                        if (useV2Engine) {
                            console.warn('[3D] engine3d-v2 failed, falling back to engine3d r128:', err);
                            return window.__loadLazyBundle('engine3d').catch((err2) => {
                                _engine3dLoadPromise = null;
                                throw err2;
                            });
                        }
                        _engine3dLoadPromise = null;
                        throw err;
                    });
                }
                await _engine3dLoadPromise;
            }
            if (!dungeon && typeof Dungeon3D === 'function') {
                dungeon = new Dungeon3D('viewport-canvas', { deferGpuInit: true });
                dungeon.realm = activeRealm;
                if (typeof audio !== 'undefined' && audio) dungeon.audio = audio;
                window.dungeon = dungeon;
                window.__dungeon = dungeon;
                window.__dungeonRenderer = dungeon;
                if (window.__app) window.__app.dungeon = dungeon;
                if (typeof input !== 'undefined' && input && typeof input.attachDungeon === 'function') {
                    input.attachDungeon(dungeon);
                }
                if (window.chronicleManager) {
                    window.chronicleManager.dungeon = dungeon;
                    window.chronicleManager.dungeonRenderer = dungeon;
                }
            }
        }
        if (dungeon && initGpu && typeof dungeon.ensureGpuInitialized === 'function') {
            dungeon.ensureGpuInitialized();
        }
        return dungeon;
    }
    window.__ensureEngine3DReady = ensureEngine3DReady;
    if (dungeon) {
        dungeon.realm = activeRealm;
        window.dungeon = dungeon;
        window.__dungeon = dungeon;
        window.__dungeonRenderer = dungeon;
    }
    const saveDataConn = (typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData);
    if (!saveDataConn) {
        if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(() => { ensureEngine3DReady({ initGpu: true }).catch(() => {}); }, { timeout: 2200 });
        } else {
            setTimeout(() => { ensureEngine3DReady({ initGpu: true }).catch(() => {}); }, 1200);
        }
    }
    const hud = new WebHUD('minimap-canvas');

    window.getShockboltSpriteCss = function(kind, name, glyph, sizePx = 24) {
        const dr = window.__dungeonRenderer || window.__dungeon || window.dungeon;
        if (!dr) return '';
        let res = null;
        if (kind === 'monster') {
            if (typeof dr.getMonsterAtlasUV === 'function') {
                res = dr.getMonsterAtlasUV(name, glyph);
            } else if (typeof dr.resolveMonsterAtlasEntry === 'function') {
                res = dr.resolveMonsterAtlasEntry(name, glyph);
            }
        } else {
            if (typeof dr.getItemAtlasUV === 'function') {
                res = dr.getItemAtlasUV(name, glyph);
            } else if (typeof dr.resolveItemAtlasEntry === 'function') {
                res = dr.resolveItemAtlasEntry(name, glyph);
            }
        }
        const uv = Array.isArray(res) ? res : (res && Array.isArray(res.uv) ? res.uv : null);
        if (!uv || uv.length < 4) return '';
        const isMonster = kind === 'monster';
        const cols = (res && res.cols) || Math.round(1 / Math.max(0.001, uv[2] - uv[0])) || 32;
        const rows = (res && res.rows) || Math.round(1 / Math.max(0.001, uv[3] - uv[1])) || 32;
        const bgSize = sizePx * cols;
        const atlasUrl = isMonster ? '/assets/sprites/monsters/monster_atlas.webp' : '/assets/sprites/items/item_atlas.webp';
        const col = (res && typeof res.col === 'number') ? res.col : Math.round(uv[0] * cols);
        const row = (res && typeof res.row === 'number') ? res.row : Math.round((1 - uv[3]) * rows);
        return `width: ${sizePx}px; height: ${sizePx}px; background-image: url('${atlasUrl}'); background-size: ${bgSize}px auto; background-position: -${col * sizePx}px -${row * sizePx}px;`;
    };

    let forceTerminal = false;
    let currentPhase = 'setup';

    const dispatchTerminalKey = (key) => {
        if (audio) audio.unlock();
        const effRealm = (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (lastFrame && lastFrame.realm) || 'angband';
        if (key === '10') {
            network.sendKey('1');
            network.sendKey('0');
            return;
        }
        if (terminal && typeof terminal.setSelectedKey === 'function' && key && key.length === 1) {
            terminal.setSelectedKey(key);
        }
        if (window.MenuRouter && typeof window.MenuRouter.route === 'function') {
            if (window.MenuRouter.route(key, lastFrame, effRealm)) {
                updateTerminalToolbar(lastFrame);
                if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                return;
            }
        }
        network.sendKey(key);
    };
    const terminal = new WebTerminal('terminal-canvas', dispatchTerminalKey);
    terminal.resize();
    window.__sendTerminalKey = dispatchTerminalKey;
    if (terminalContainer) {
        terminalContainer.addEventListener('click', (e) => {
            if (e.target === terminalContainer && terminalContainer.classList.contains('in-game-modal')) {
                dispatchTerminalKey('escape');
            }
        });
    }

    if (window.RealmGrimoireDeck && typeof window.RealmGrimoireDeck.setMode === 'function') {
        let savedGrimoireMode = 'classic';
        try {
            const m = localStorage.getItem('yasd3d_grimoire_mode');
            if (m && window.RealmGrimoireDeck.isSupportedMode(m)) savedGrimoireMode = m;
        } catch (_) {}
        window.RealmGrimoireDeck.setMode(savedGrimoireMode);
    }

    const setEngineMode = (mode, persistPref = true) => {
        if (engineMode === mode && network) return;
        engineMode = mode;
        if (persistPref) {
            try {
                localStorage.setItem('yasd3d_engine_mode_v2', mode);
                if (isApk) localStorage.setItem('angband_engine_mode', mode);
            } catch (_) {}
        }
        const prevNet = network;
        if (prevNet) {
            for (const cb of ['onHello', 'onFrame', 'onBye', 'onError', 'onStatus', 'onPing', 'onQueue', 'onSave', 'onSavePersisted', 'onOfflineCommand', 'onCommands', 'onSpells', 'onEvent', 'onWasmFallback']) {
                prevNet[cb] = null;
            }
            try {
                prevNet.disconnect();
            } catch (_) {}
        }
        network = (mode === 'cloud' && window.GameNetwork) ? new GameNetwork() : new LocalGameBridge();
        window.__app.network = network;
        if (typeof input !== 'undefined' && input) {
            input.network = network;
            if (input.quickActions) input.quickActions.network = network;
        }
        if (typeof dispatcher !== 'undefined' && dispatcher) {
            dispatcher.sendKey = (k) => network && network.sendKey(k);
        }
        bindNetworkEventHandlers();
        updateEngineModeUI();
        checkSaves();
    };

    const updateEngineModeUI = () => {
        const menuPwaLabel = document.getElementById('menu-pwa-label');
        const menuPwaDesc = document.getElementById('menu-pwa-desc');
        if (isApk) {
            if (menuPwaLabel) menuPwaLabel.textContent = 'Play in Web Client Online (Cloud Realm)';
            if (menuPwaDesc) menuPwaDesc.textContent = 'Connect to the live multiplayer Cloud Realm or visit yasd3d.com online.';
        } else {
            if (menuPwaLabel) menuPwaLabel.textContent = 'Standalone Apps & Downloads (Android / PC)';
            if (menuPwaDesc) menuPwaDesc.textContent = 'Download standalone offline Android APK or Windows PC client, or install as an app.';
        }
        if (hud && hud.pingBadge) {
            if (engineMode === 'local') {
                hud.pingBadge.textContent = '⚡ Local 0ms [Worker]';
                hud.pingBadge.style.color = '#38bdf8';
            } else {
                hud.pingBadge.textContent = 'Cloud [Connecting...]';
                hud.pingBadge.style.color = '#ffd700';
            }
        }
    };

    let birthReviewActive = false;
    let wantBirthReview = false;

    const setForceTerminal = (val) => {
        forceTerminal = Boolean(val);
        window.__manualTerminalOpen = forceTerminal;
        if (!forceTerminal && window.MerchantOverlay3D && typeof window.MerchantOverlay3D.sync === 'function' && lastFrame) {
            try { window.MerchantOverlay3D.sync(lastFrame); } catch (_) {}
        }
        const focusEl = document.getElementById(forceTerminal ? 'terminal-canvas' : 'viewport-canvas');
        if (window.YasdPrimitives && typeof window.YasdPrimitives.runViewTransition === 'function') {
            window.YasdPrimitives.runViewTransition(() => updateViewMode(), { focusTarget: focusEl });
        } else {
            updateViewMode();
            if (focusEl && typeof focusEl.focus === 'function') {
                try { focusEl.focus({ preventScroll: true }); } catch (_) {}
            }
        }
    };

    const toggleTerminalView = () => setForceTerminal(!forceTerminal);

    let quickBirthActive = false;
    let quickBirthStep = 0;
    let lastQuickBirthSig = '';
    let quickBirthStallCount = 0;
    let quickBirthArchetype = null;
    let quickBirthPlanner = null;
    let birthConfirming = false;
    let lastBirthConfirmSig = '';
    let silqStatAllocated = false;
    let silqSkillAllocated = false;
    let silqNameSent = false;
    let quickBirthNameSent = false;
    let quickBirthStatsLowered = false;
    let lastQuickBirthFrameSeq = -1;
    const rawTermText = (f) => (f && f.term && f.term.rows ? f.term.rows.map(r => r.g || '').join('\n') : '');
    let quickBirthStallTimer = null;
    let quickBirthIdleNudges = 0;
    let lastSetupStallSig = '';
    const clearQuickBirthStallTimer = () => {
        if (quickBirthStallTimer) { clearTimeout(quickBirthStallTimer); quickBirthStallTimer = null; }
        quickBirthIdleNudges = 0;
        lastSetupStallSig = '';
    };
    const armQuickBirthStallTimer = () => {
        if (quickBirthStallTimer) clearTimeout(quickBirthStallTimer);
        quickBirthStallTimer = setTimeout(() => {
            quickBirthStallTimer = null;
            if (appState !== 'game' || (currentPhase === 'play' && lastFrame && lastFrame.map) || (!quickBirthActive && !birthConfirming)) return;
            const lf = lastFrame;
            const s = rawTermText(lf).toLowerCase();
            if (quickBirthIdleNudges < 3 && network && typeof network.sendKey === 'function') {
                quickBirthIdleNudges++;
                let k = 'enter';
                if (/編集モード|edit mode|初期オプション|最低限|set minimum/.test(s)) k = 'escape';
                else if (/\[y\/n\]|\(y\/n\)|よろしいですか/.test(s)) k = 'y';
                else if ((lf && lf.ui && lf.ui.more) || /-more-|-続く-|何かキー/.test(s)) k = 'space';
                network.sendKey(k);
                armQuickBirthStallTimer();
            } else {
                cancelQuickBirth();
                setLoadingCurtain(false);
                forceTerminal = true;
                updateViewMode(lf);
            }
        }, 5000);
    };
    let quickBirthIgnoreUntilSeq = 0;
    let quickBirthIgnoreExpiresAt = 0;
    let quickBirthIgnorePrompt = '';
    let fcbRaceDone = false;
    let fcbClassDone = false;
    let fcbPersDone = false;

    const cancelQuickBirth = () => {
        quickBirthActive = false;
        quickBirthStep = 0;
        lastQuickBirthSig = '';
        quickBirthStallCount = 0;
        quickBirthArchetype = null;
        quickBirthPlanner = null;
        birthConfirming = false;
        lastBirthConfirmSig = '';
        silqStatAllocated = false;
        silqSkillAllocated = false;
        silqNameSent = false;
        quickBirthNameSent = false;
        quickBirthStatsLowered = false;
        lastQuickBirthFrameSeq = -1;
        clearQuickBirthStallTimer();
        quickBirthIgnoreUntilSeq = 0;
        quickBirthIgnoreExpiresAt = 0;
        quickBirthIgnorePrompt = '';
        fcbRaceDone = false;
        fcbClassDone = false;
        fcbPersDone = false;
    };

    const confirmHeroBirth = () => {
        if (birthConfirming) return;
        cancelQuickBirth();
        wantBirthReview = false;
        birthReviewActive = false;
        if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
            window.BirthReview.resetBanner();
        }
        birthConfirming = true;
        lastBirthConfirmSig = rawTermText(lastFrame).trim();
        setLoadingCurtain(true, 'Loading High-Res Stone & Dungeon Textures...', 34);
        network.sendKey('enter');
        armQuickBirthStallTimer();
    };

    const finalizeHeroBirth = () => {
        cancelQuickBirth();
        wantBirthReview = false;
        birthReviewActive = false;
        if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
            window.BirthReview.resetBanner();
        }
        birthConfirming = false;
        lastBirthConfirmSig = '';
        forceTerminal = false;
        window.__manualTerminalOpen = false;
        if (audio && audio._themeMode === 'menu' && typeof audio.stopThemeMusic === 'function') {
            audio.stopThemeMusic(0.9);
        }
        if (terminalContainer) {
            terminalContainer.classList.add('hidden');
            terminalContainer.classList.remove('in-game-modal');
        }
        document.body.classList.remove('terminal-mode-active');
        if (input) input.setTerminalMode(false);
        const quickBirthBtn = document.getElementById('btn-quick-birth');
        const termRerollBtn = document.getElementById('btn-term-reroll');
        const termCustomBtn = document.getElementById('btn-term-custom');
        const termAdvanceBtn = document.getElementById('btn-term-advance');
        const termEscapeBtn = document.getElementById('btn-term-escape');
        const terminalTitle = document.getElementById('term-title') || document.getElementById('terminal-title');
        if (quickBirthBtn) quickBirthBtn.style.display = 'none';
        if (termRerollBtn) termRerollBtn.style.display = 'none';
        if (termCustomBtn) termCustomBtn.style.display = 'none';
        if (termAdvanceBtn) {
            termAdvanceBtn.style.display = 'none';
            termAdvanceBtn.textContent = 'Advance (Enter)';
        }
        if (termEscapeBtn) {
            termEscapeBtn.style.display = 'inline-flex';
            termEscapeBtn.textContent = 'Back (Esc)';
        }
        if (terminalTitle) {
            terminalTitle.textContent = (REALM_DATA[activeRealm] ? REALM_DATA[activeRealm].name.toUpperCase() : 'ANGBAND') + ' CLASSIC TERMINAL';
        }
        updateViewMode(lastFrame);
    };

    let wasInStore = false;

    const _sjisDecodeCache = new Map();
    function decodeHengbandText(str) {
        if (!str) return '';
        const cache = (this && typeof this === 'object' && this !== window)
            ? (this._sjisDecodeCache = this._sjisDecodeCache || new Map())
            : _sjisDecodeCache;
        const cached = cache.get(str);
        if (cached !== undefined) return cached;
        let res = str;
        if (/[\u3000-\u9faf]/.test(str)) {
            res = str;
        } else if (terminal && typeof terminal.decodeText === 'function') {
            res = terminal.decodeText(str);
        }
        if (cache.size >= 512) {
            const oldest = cache.keys().next().value;
            cache.delete(oldest);
        }
        cache.set(str, res);
        return res;
    }

    const enterBirthReview = (frame) => {
        cancelQuickBirth();
        birthConfirming = false;
        birthReviewActive = true;
        wantBirthReview = true;
        forceTerminal = true;
        setLoadingCurtain(false);
        updateViewMode(frame);
        if (frame && frame.term && terminal && typeof terminal.render === 'function') {
            terminal.render(frame.term);
        }
        if (typeof updateTerminalToolbar === 'function') {
            updateTerminalToolbar(frame);
        }
        if (window.BirthReview && typeof window.BirthReview.syncBanner === 'function') {
            window.BirthReview.syncBanner(true, frame, activeRealm, {
                onEmbark: confirmHeroBirth,
                onReroll: rerollHero,
                onCustom: startCustomHeroCreation,
                onMainMenu: returnToMainMenu,
                onSwitchRealm: switchRealmAndReroll
            });
            window.BirthReview.startReviewTexturePrewarm(activeRealm, dungeon);
        }
    };

    function classifyQuickBirthPrompt(screenText) {
        if (!screenText) return '';
        if (screenText.includes('allocate points to skills') || screenText.includes('skill increases') || screenText.includes('accept skills')) return 'silq-skills';
        if (screenText.includes('allocate points to stats') || screenText.includes('accept stats')) return 'silq-stats';
        if (screenText.includes('enter accept name') || screenText.includes('accept name') || screenText.includes('tab random name')) return 'silq-name';
        if (screenText.includes('toggle personalities') || screenText.includes('choose 2 or more')) return 'fcb-personality';
        if (screenText.includes('enter a name for your character') || screenText.includes("enter your player's name") || screenText.includes('enter name:') || screenText.includes('名前を入力') || screenText.includes('キャラクターの名前')) return 'enter-name';
        if (screenText.includes('accept character') || screenText.includes('start over, or enter to continue') || screenText.includes('pre-embark character review')) return 'review';
        return '';
    }

    const armQuickBirthIgnore = (frameSeq, keyCount, minMs, perKeyMs, promptTag) => {
        if (typeof frameSeq !== 'number' || keyCount <= 0) return;
        const isLocal = Boolean(network && (network.isLocal || network.isLocalBridge || (network.bridge && network.bridge.isLocal)));
        const rawDur = Math.max(minMs, keyCount * perKeyMs);
        quickBirthIgnoreUntilSeq = frameSeq + keyCount;
        quickBirthIgnoreExpiresAt = Date.now() + (isLocal ? Math.min(rawDur, 1100) : rawDur);
        quickBirthIgnorePrompt = promptTag || '';
    };

    function stepQuickBirth(frame) {
        if (!quickBirthActive || !frame) return;
        const rawText = rawTermText(frame);
        const decodedText = decodeHengbandText(rawText);
        const screenText = (rawText + '\n' + decodedText).toLowerCase();
        const hasMore = screenText.includes('-more-') || screenText.includes('-続く-') || (frame.ui && frame.ui.more);
        // Once in active play with valid map and player object,
        // birth is 100% finished: dismiss terminal and switch directly to 3D world view!
        if (frame.phase === 'play' && frame.map && frame.player && !hasMore) {
            finalizeHeroBirth();
            return;
        }
        if (typeof frame.seq === 'number' && frame.seq === lastQuickBirthFrameSeq) {
            return;
        }
        if (typeof frame.seq === 'number') {
            lastQuickBirthFrameSeq = frame.seq;
        }
        if (quickBirthIgnoreUntilSeq > 0) {
            const curPromptTag = classifyQuickBirthPrompt(screenText);
            const promptChanged = Boolean(quickBirthIgnorePrompt && curPromptTag && curPromptTag !== quickBirthIgnorePrompt);
            if (!promptChanged && Date.now() <= quickBirthIgnoreExpiresAt && (typeof frame.seq !== 'number' || frame.seq < quickBirthIgnoreUntilSeq)) {
                return;
            }
            quickBirthIgnoreUntilSeq = 0;
            quickBirthIgnoreExpiresAt = 0;
            quickBirthIgnorePrompt = '';
        }
        const isSilqReviewFrame = activeRealm === 'silq' && (screenText.includes('accept character') || (silqNameSent && screenText.includes('step back')));
        const isFinalEmbarkFrame = screenText.includes('pre-embark character review')
            || screenText.includes('start over, or enter to continue')
            || screenText.includes("['q'uit, 's'tart over, or enter to continue]")
            || screenText.includes('ゲーム開始')
            || screenText.includes('冒険に出ますか')
            || isSilqReviewFrame
            || (activeRealm !== 'hengband'
                && !screenText.includes('choose ')
                && !screenText.includes('allocate points')
                && !screenText.includes('set minimum stats')
                && !screenText.includes('previous roll')
                && !screenText.includes("hit 'r' to reroll")
                && (screenText.includes('accept character') || screenText.includes('or enter to accept') || screenText.includes("['r'eroll") || screenText.includes("'r' to reroll")));
        if (wantBirthReview && isFinalEmbarkFrame) {
            enterBirthReview(frame);
            return;
        }
        if (++quickBirthStep > 120) {
            quickBirthActive = false;
            lastQuickBirthSig = '';
            quickBirthStallCount = 0;
            forceTerminal = true;
            setLoadingCurtain(false);
            updateViewMode(frame);
            console.warn('[QuickStart] Exceeded maximum auto-birth steps; switching to interactive terminal.');
            return;
        }
        const birthSig = `${frame.phase || ''}:${(frame.term && frame.term.cursor) ? `${frame.term.cursor.x},${frame.term.cursor.y}` : ''}:${rawText.slice(0, 600)}|${rawText.slice(-320)}`;
        if (birthSig === lastQuickBirthSig) {
            quickBirthStallCount++;
        } else {
            lastQuickBirthSig = birthSig;
            quickBirthStallCount = 0;
        }
        if (quickBirthStallCount >= 2) {
            const recoveryKeys = ['*', 'a', 'space', 'enter', 'y', 'escape'];
            network.sendKey(recoveryKeys[(quickBirthStallCount - 2) % recoveryKeys.length]);
            return;
        }
        if (!quickBirthPlanner && window.RealmCartridge && typeof window.RealmCartridge.createRandomBirthPlanner === 'function') {
            quickBirthPlanner = window.RealmCartridge.createRandomBirthPlanner(activeRealm, quickBirthArchetype);
        }
        const planner = quickBirthPlanner || {
            magicRealmKey: ['a', 'b', 'c', 'd', 'e', 'f'][Math.floor(Math.random() * 6)],
            fcbPersonalityKeys: ['a', 'c'],
            cartridgeRoleKey: '*',
            silqStatSequence: ['6', '6', '6', '2', '6', '6', '2', '6', '6', '2', '6', 'enter'],
            silqSkillSequence: ['6', '6', '6', '2', '2', '6', '6', '2', '2', '6', '6', 'enter']
        };
        // 1. FrogComposBand Starting Stat Allocation ("Enter your starting stats" / "Enter to begin play")
        if (screenText.includes('enter your starting stats') && screenText.includes('begin play')) {
            const ptsMatch = rawText.match(/Points\s+Left\s*:\s*(-?\d+)/i) || rawText.match(/points\s+remaining\s*:\s*(-?\d+)/i);
            const ptsLeft = ptsMatch ? parseInt(ptsMatch[1], 10) : 0;
            if (ptsLeft < 0) {
                network.sendKey('r');
                return;
            }
            if (wantBirthReview) {
                enterBirthReview(frame);
                return;
            }
            network.sendKey('enter');
            return;
        }
        // 1b. Vanilla Angband Quickstart prompt: do not reuse previous character during quick birth; roll fresh with 'n'
        if (screenText.includes('use as is') || screenText.includes("'y': use as is") || screenText.includes("'n': redo")) {
            network.sendKey('n');
            return;
        }
        // 2. Universal Confirmation Prompts ([y/n] or are you sure or よろしいですか)
        if (screenText.includes('[y/n]') || screenText.includes('(y/n)') || screenText.includes('are you sure') || screenText.includes('よろしいですか')) {
            network.sendKey('y');
            return;
        }
        // 3. Hengband Birth Options screen -> escape to accept options
        if (screenText.includes('esc:accept') || screenText.includes('birth options') || screenText.includes('esc to return') ||
            screenText.includes('smart_learn') || (screenText.includes('esc:終了') && screenText.includes('初期オプション'))) {
            quickBirthStatsLowered = false;
            network.sendKey('escape');
            return;
        }
        // 4. Hengband Stat Roller & Attribute Limits: lower stat_limit[0..5] to 3 via n/2 before escape so exe_auto_roller never spins 1/14M rolls
        if (screenText.includes('set minimum stats') || screenText.includes('enter for goto next') || screenText.includes('最低限得たい能力値')) {
            if (!quickBirthStatsLowered) {
                quickBirthStatsLowered = true;
                const keys = ['n', '2', 'n', '2', 'n', '2', 'n', '2', 'n', '2', 'n', '2', 'escape'];
                for (const k of keys) network.sendKey(k);
                if (typeof frame.seq === 'number') {
                    quickBirthIgnoreUntilSeq = frame.seq + keys.length;
                    quickBirthIgnoreExpiresAt = Date.now() + Math.max(3500, keys.length * 250);
                }
            } else {
                network.sendKey('escape');
            }
            return;
        }
        if (screenText.includes('体格/地位の最小値/最大値') || screenText.includes('set minimum/maximum attribute') ||
            screenText.includes('escで停止') || screenText.includes('hit esc to stop')) {
            network.sendKey('escape');
            return;
        }
        if (screenText.includes('能力値を抽選') || screenText.includes('この数値に決定') || screenText.includes('能力値の決定') || screenText.includes('能力値決定') || screenText.includes('次の数値')) {
            network.sendKey('enter');
            return;
        }
        // 5. Hengband Realm Selection (for spellcasting & Elementalist classes) -> use '*' when random offered or clamp to (a-X)
        if (screenText.includes('choose a realm') || screenText.includes('choose realm') || screenText.includes('realm 1:') ||
            screenText.includes('魔法領域') || screenText.includes('領域を選んで') ||
            screenText.includes('元素系統') || screenText.includes('system of element')) {
            if (rawText.includes('*)') || screenText.includes('*)')) {
                network.sendKey('*');
            } else {
                const rangeMatch = rawText.match(/\(([a-z])-([a-z])\)/i);
                const cand = String(planner.magicRealmKey || 'a').toLowerCase();
                if (rangeMatch && cand >= rangeMatch[1].toLowerCase() && cand <= rangeMatch[2].toLowerCase()) {
                    network.sendKey(cand);
                } else {
                    network.sendKey(rangeMatch ? rangeMatch[1].toLowerCase() : 'a');
                }
            }
            return;
        }
        // 6. FrogComposBand Mode Selection: 'n' is Normal Mode (never 'b' Beginner which forces pre-rolled Hobbit Rogue)
        if (screenText.includes('choose the type of game to play')) {
            network.sendKey('n');
            return;
        }
        if (activeRealm === 'frogcomposband') {
            if (screenText.includes('change race') && screenText.includes('change class')) {
                if (!fcbRaceDone) {
                    fcbRaceDone = true;
                    network.sendKey('r');
                    return;
                }
                if (!fcbClassDone) {
                    fcbClassDone = true;
                    network.sendKey('c');
                    return;
                }
                if (!fcbPersDone) {
                    fcbPersDone = true;
                    network.sendKey('p');
                    return;
                }
                network.sendKey('enter');
                return;
            }
            if (screenText.includes('choose patron') || screenText.includes('choose a patron') || screenText.includes('*) random')) {
                network.sendKey('*');
                return;
            }
            if (screenText.includes('choose a realm') || screenText.includes('choose realm') || screenText.includes('realm 1:')) {
                network.sendKey(planner.magicRealmKey || 'a');
                return;
            }
        }
        if (screenText.includes('ret) next screen') || screenText.includes('next screen')) {
            network.sendKey('enter');
            return;
        }
        // 7. Vanilla Angband autoroller / quick-finish
        if (screenText.includes('finish the character with random') || screenText.includes("'@' to finish") || screenText.includes("'@' finish")) {
            network.sendKey('@');
            return;
        }
        // 8. Sil-Q / Hengband / FrogComposBand / NetHack / DCSS / Brogue / Rogue Random Option Menu
        if (screenText.includes('choose a sex') || screenText.includes('choose a race') ||
            screenText.includes('choose a class') || screenText.includes('choose a personality') ||
            screenText.includes('choose patron') || screenText.includes('choose a patron') ||
            screenText.includes('性別を選んで') || screenText.includes('種族を選んで') ||
            screenText.includes('職業を選んで') || screenText.includes('性格を選んで') ||
            screenText.includes('random menu item') || screenText.includes('* random') ||
            screenText.includes('*) random') || screenText.includes('*)ランダム') ||
            screenText.includes('choose your race') || screenText.includes('choose your class') ||
            screenText.includes('choose house') || screenText.includes('choose a house') ||
            screenText.includes('choose your role') || screenText.includes('choose your adventurer')) {
            quickBirthStatsLowered = false;
            const isCartridgeRoleMenu = screenText.includes('choose your adventurer') || screenText.includes('choose your role');
            network.sendKey((isCartridgeRoleMenu && quickBirthArchetype && planner.cartridgeRoleKey) ? planner.cartridgeRoleKey : '*');
            return;
        }
        // 8b. FrogComposBand Split Personality Selection (choose 2 or more, ENTER to accept)
        if (screenText.includes('toggle personalities') || screenText.includes('choose 2 or more')) {
            const pKeys = Array.isArray(planner.fcbPersonalityKeys) ? planner.fcbPersonalityKeys : ['a', 'd'];
            pKeys.forEach(pk => network.sendKey(pk));
            network.sendKey('enter');
            armQuickBirthIgnore(frame.seq, pKeys.length + 1, 3500, 350, 'fcb-personality');
            return;
        }
        // 9. Sil-Q Skills & Stats Allocation
        if (screenText.includes('allocate points to skills') || screenText.includes('skill increases') || screenText.includes('accept skills')) {
            const expMatch = rawText.match(/(?:Points|Experience)\s+Left\s*:\s*(-?\d+)/i);
            const expLeft = expMatch ? parseInt(expMatch[1], 10) : 5000;
            if (!silqSkillAllocated && expLeft >= 100) {
                silqSkillAllocated = true;
                const skillKeys = (typeof planner.computeSilqSkillKeys === 'function')
                    ? planner.computeSilqSkillKeys(rawText)
                    : (Array.isArray(planner.silqSkillSequence) ? planner.silqSkillSequence : ['6', '6', '6', '2', '2', '6', '6', '2', '2', '6', '6', 'enter']);
                skillKeys.forEach(k => network.sendKey(k));
                if (skillKeys.length > 1) armQuickBirthIgnore(frame.seq, skillKeys.length, 4500, 350, 'silq-skills');
            } else if (expLeft < 0) {
                network.sendKey('r');
                silqSkillAllocated = false;
            } else {
                network.sendKey('enter');
            }
            return;
        }
        if (screenText.includes('allocate points to stats') || screenText.includes('accept stats')) {
            const ptsMatch = rawText.match(/Points\s+Left\s*:\s*(-?\d+)/i);
            const ptsLeft = ptsMatch ? parseInt(ptsMatch[1], 10) : 13;
            if (!silqStatAllocated && ptsLeft > 0) {
                silqStatAllocated = true;
                const seq = Array.isArray(planner.silqStatSequence)
                    ? planner.silqStatSequence
                    : ['6', '6', '6', '2', '6', '6', '2', '6', '6', '2', '6', 'enter'];
                let sentCount = seq.length;
                if (ptsLeft !== 13) { network.sendKey('r'); sentCount++; }
                seq.forEach(k => network.sendKey(k));
                if (sentCount > 1) armQuickBirthIgnore(frame.seq, sentCount, 4500, 350, 'silq-stats');
            } else if (ptsLeft < 0) {
                network.sendKey('r');
                silqStatAllocated = false;
            } else {
                network.sendKey('enter');
            }
            return;
        }
        // 10. History, Age/Height/Weight, Name Prompts
        if (screenText.includes('accept history') || screenText.includes('reroll history') || screenText.includes('accept age/height/weight')) {
            network.sendKey('enter');
            return;
        }
        if (screenText.includes('enter accept name') || screenText.includes('accept name') || screenText.includes('tab random name')) {
            if (!silqNameSent) {
                silqNameSent = true;
                armQuickBirthIgnore(frame.seq, 1, 2500, 0, 'silq-name');
                network.sendKey('tab');
                return;
            }
            armQuickBirthIgnore(frame.seq, 1, 2500, 0, 'silq-name');
            network.sendKey('enter');
            return;
        }
        if (screenText.includes("enter a name for your character") || screenText.includes("enter your player's name") ||
            screenText.includes("enter name:") || screenText.includes('名前を入力') || screenText.includes('キャラクターの名前')) {
            const desiredName = (network && network.currentChar && network.currentChar !== 'Adventurer' && !/_[A-Z]{3,5}_\d{4}/.test(network.currentChar))
                ? formatDisplayHeroName(network.currentChar)
                : '';
            if (!quickBirthNameSent) {
                quickBirthNameSent = true;
                let sentKeys = 0;
                const needsRewrite = Boolean(desiredName && (!rawText.toLowerCase().includes(desiredName.toLowerCase()) || /_[a-z]{3,5}_\d{4}/i.test(rawText)));
                if (needsRewrite) {
                    if (activeRealm === 'hengband') {
                        // Hengband askfor() starts in TERM_YELLOW mode: first printable ASCII char auto-clears initial_value (asking-player.cpp:141-144).
                        const safeName = desiredName.replace(/[^\x20-\x7e]/g, '').slice(0, 15) || 'Hero';
                        for (const ch of safeName) { network.sendKey(ch); sentKeys++; }
                    } else {
                        if (activeRealm !== 'silq') { network.sendKey('C-u'); sentKeys++; }
                        for (let i = 0; i < 36; i++) { network.sendKey('backspace'); sentKeys++; }
                        for (const ch of desiredName) { network.sendKey(ch); sentKeys++; }
                    }
                }
                network.sendKey('enter');
                sentKeys++;
                if (typeof frame.seq === 'number' && sentKeys > 1) {
                    const isLocal = Boolean(network && (network.isLocal || network.isLocalBridge || (network.bridge && network.bridge.isLocal)));
                    const rawDur = Math.max(3000, sentKeys * 250);
                    quickBirthIgnoreUntilSeq = frame.seq + sentKeys;
                    quickBirthIgnoreExpiresAt = Date.now() + (isLocal ? Math.min(rawDur, 1100) : rawDur);
                    quickBirthIgnorePrompt = 'enter-name';
                }
            } else {
                network.sendKey('enter');
            }
            return;
        }
        // 11. Post-review background edit & embark screens (Hengband / Sil-Q / Vanilla)
        if (screenText.includes('編集モード') || screenText.includes('character background - edit mode')) {
            network.sendKey('escape');
            return;
        }
        if (screenText.includes('character background') || screenText.includes('cursor key for move, enter for end') ||
            screenText.includes('生い立ち') || screenText.includes('編集済み')) {
            network.sendKey('enter');
            return;
        }
        if (screenText.includes("start over, or enter to continue") || screenText.includes("['q'uit, 's'tart over, or enter to continue]") ||
            screenText.includes('ゲーム開始') || screenText.includes('冒険に出ますか') ||
            (screenText.includes('step back') && screenText.includes('continue')) ||
            (activeRealm === 'silq' && silqNameSent && screenText.includes('step back'))) {
            if (wantBirthReview) {
                enterBirthReview(frame);
                return;
            }
            network.sendKey('enter');
            return;
        }
        if (wantBirthReview && (screenText.includes("'r' to reroll") || screenText.includes('or enter to accept') || screenText.includes("['r'eroll") || screenText.includes('accept character'))) {
            enterBirthReview(frame);
            return;
        }
        // 12. More prompts or splash screens (EN + JP)
        if (hasMore || screenText.includes('press any key') || screenText.includes('hit any key') ||
            screenText.includes('press space') || screenText.includes('press any other key to play') ||
            screenText.includes('press ? for credits') || screenText.includes('何かキーを押して')) {
            network.sendKey('space');
            return;
        }
        if (screenText.includes('into the vast and echoing gloom') || screenText.includes('down awful corridors') ||
            screenText.includes('depths they went alone') || screenText.includes('menace dark enshrined') ||
            screenText.includes('when the world is old') || screenText.includes('rephial.org') || screenText.includes('last battle be gathered')) {
            network.sendKey('enter');
            return;
        }
        // 13. Fallback selection menu
        if (screenText.includes('select your character') || screenText.includes('choose a') || screenText.includes('selection')) {
            network.sendKey('@');
            return;
        }
        network.sendKey('enter');
    }

    const rerollHero = () => {
        const curSeq = (lastFrame && typeof lastFrame.seq === 'number') ? lastFrame.seq : 0;
        cancelQuickBirth();
        wantBirthReview = true;
        birthReviewActive = false;
        forceTerminal = true;
        if (audio && typeof audio.playMenuNav === 'function') audio.playMenuNav();
        const currentRealm = (typeof getActiveRealm === 'function') ? getActiveRealm() : activeRealm;
        const isCartridge = currentRealm === 'nethack' || currentRealm === 'dcss' || currentRealm === 'brogue' || currentRealm === 'rogue' || currentRealm === 'ryod';
        if (currentRealm === 'silq' || currentRealm === 'frogcomposband' || currentRealm === 'hengband') {
            if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
                window.BirthReview.resetBanner();
            }
            try {
                if (network && typeof network.leaveSession === 'function') network.leaveSession({ discard: true });
                else if (network && typeof network.disconnect === 'function') network.disconnect();
            } catch (_) {}
            hasEnteredPlay = false;
            currentPhase = 'setup';
            appState = 'mainMenu';
            lastFrame = null;
            window.__lastFrame = null;
            startNewRandomHero();
            return;
        }
        if (isCartridge) {
            quickBirthIgnoreUntilSeq = curSeq + 1;
            quickBirthIgnoreExpiresAt = Date.now() + 600;
            network.sendKey('r');
        } else {
            // Vanilla Angband
            const rawText = (lastFrame && lastFrame.term && lastFrame.term.rows ? lastFrame.term.rows.map(r => r.g || '').join('\n') : '').toLowerCase();
            quickBirthIgnoreUntilSeq = curSeq + 1;
            quickBirthIgnoreExpiresAt = Date.now() + 600;
            if (rawText.includes("'r' to reroll") || rawText.includes("['r'eroll") || rawText.includes("r to reroll")) {
                network.sendKey('r');
            } else if (rawText.includes('use as is') || rawText.includes("'y': use")) {
                network.sendKey('n');
            } else {
                network.sendKey('s');
            }
        }
        quickBirthActive = true;
        quickBirthStep = 0;
        const terminalTitle = document.getElementById('term-title') || document.getElementById('terminal-title');
        if (terminalTitle) {
            terminalTitle.textContent = '🎲 REROLLING HERO...';
        }
    };

    const previousStatRoll = () => {
        if (audio && typeof audio.playMenuNav === 'function') audio.playMenuNav();
        network.sendKey('p');
        const terminalTitle = document.getElementById('term-title') || document.getElementById('terminal-title');
        if (terminalTitle) {
            terminalTitle.textContent = '⏪ RESTORING PREVIOUS ROLL...';
        }
    };

    const startCustomHeroCreation = () => {
        cancelQuickBirth();
        wantBirthReview = false;
        birthReviewActive = false;
        if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
            window.BirthReview.resetBanner();
        }
        forceTerminal = true;
        if (audio && typeof audio.playMenuNav === 'function') audio.playMenuNav();
        const currentRealm = (typeof getActiveRealm === 'function') ? getActiveRealm() : activeRealm;
        const isCartridge = currentRealm === 'nethack' || currentRealm === 'dcss' || currentRealm === 'brogue' || currentRealm === 'rogue' || currentRealm === 'ryod';
        if (isCartridge) {
            network.sendKey('c');
        } else if (currentRealm === 'silq' || currentRealm === 'frogcomposband') {
            network.sendKey('escape');
        } else if (currentRealm === 'hengband') {
            network.sendKey('S');
        } else {
            network.sendKey('s');
        }
        quickBirthActive = false;
        quickBirthStep = 0;
    };

    const switchRealmAndReroll = (targetRealm) => {
        const cleanRealm = String(targetRealm || '').toLowerCase();
        if (!REALM_DATA[cleanRealm]) return;
        if (hasEnteredPlay && appState === 'game') {
            const current = REALM_DATA[activeRealm] || REALM_DATA.angband;
            showRealmToast(`Active Realm: ${current.name} • Return to Main Menu before switching realms.`);
            return;
        }
        if (cleanRealm === activeRealm) {
            rerollHero();
            return;
        }
        cancelQuickBirth();
        wantBirthReview = true;
        birthReviewActive = false;
        if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
            window.BirthReview.resetBanner();
        }
        try {
            if (network && typeof network.leaveSession === 'function') {
                network.leaveSession({ discard: true });
            } else if (network && typeof network.disconnect === 'function') {
                network.disconnect();
            }
        } catch (_) {}
        if (dungeon && typeof dungeon.resetSessionState === 'function') dungeon.resetSessionState();
        if (hud && typeof hud.resetMessages === 'function') hud.resetMessages();
        lastFrame = null;
        window.__lastFrame = null;
        if (window.__app) window.__app.lastFrame = null;
        hasEnteredPlay = false;
        currentPhase = 'setup';
        appState = 'mainMenu';
        if (cleanRealm !== 'ryod') {
            window.__activeRyodBlueprint = null;
        }
        selectRealm(cleanRealm, false);
        if (cleanRealm === 'ryod') {
            const heroName = generateHeroName('ryod');
            ensureRyodForgeReady().finally(() => startGame({
                realm: 'ryod',
                charName: heroName,
                saveFile: generateSaveSlotName(heroName, 'ryod'),
                isNew: true,
                autoBirth: true
            }));
            return;
        }
        startNewRandomHero();
    };

    // Terminal Toolbar action buttons
    const quickBirthBtn = document.getElementById('btn-quick-birth');
    const launchBirthPreset = (preset) => {
        if (audio) audio.unlock();
        if (currentPhase === 'play') { startNewRandomHero(); return; }
        cancelQuickBirth();
        quickBirthArchetype = preset || null;
        quickBirthPlanner = null;
        quickBirthActive = true;
        quickBirthStep = 0;
        if (lastFrame) stepQuickBirth(lastFrame);
        else network.sendKey('enter');
    };
    if (quickBirthBtn) {
        quickBirthBtn.addEventListener('click', () => launchBirthPreset(null));
    }
    const birthHelperRandom = document.getElementById('btn-birth-helper-random');
    if (birthHelperRandom) {
        birthHelperRandom.addEventListener('click', () => {
            if (audio) { audio.unlock(); if (typeof audio.playMenuSelect === 'function') audio.playMenuSelect(); }
            const curRealm = (typeof getActiveRealm === 'function') ? getActiveRealm() : activeRealm;
            const planner = (window.RealmCartridge && typeof window.RealmCartridge.createRandomBirthPlanner === 'function')
                ? window.RealmCartridge.createRandomBirthPlanner(curRealm, Math.random)
                : null;
            const screenText = (lastFrame && lastFrame.term && lastFrame.term.rows)
                ? lastFrame.term.rows.map(r => r.g || '').join('\n').toLowerCase()
                : '';
            const key = planner ? planner.nextKey(screenText, lastFrame, 0) : '*';
            network.sendKey(key || '*');
        });
    }
    const birthHelperMelee = document.getElementById('btn-birth-helper-melee');
    if (birthHelperMelee) birthHelperMelee.addEventListener('click', () => launchBirthPreset('melee'));
    const birthHelperRanged = document.getElementById('btn-birth-helper-ranged');
    if (birthHelperRanged) birthHelperRanged.addEventListener('click', () => launchBirthPreset('ranged'));
    const birthHelperMagic = document.getElementById('btn-birth-helper-magic');
    if (birthHelperMagic) birthHelperMagic.addEventListener('click', () => launchBirthPreset('magic'));
    const birthHelperFast = document.getElementById('btn-birth-helper-fast');
    if (birthHelperFast) birthHelperFast.addEventListener('click', () => launchBirthPreset(null));
    const termRerollBtn = document.getElementById('btn-term-reroll');
    if (termRerollBtn) termRerollBtn.addEventListener('click', (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } if (audio) audio.unlock(); rerollHero(); });
    const termCustomBtn = document.getElementById('btn-term-custom');
    if (termCustomBtn) termCustomBtn.addEventListener('click', () => { if (audio) audio.unlock(); startCustomHeroCreation(); });
    const termAdvanceBtn = document.getElementById('btn-term-advance');
    if (termAdvanceBtn) {
        termAdvanceBtn.addEventListener('click', () => {
            if (audio) audio.unlock();
            if (birthReviewActive) {
                confirmHeroBirth();
                return;
            }
            if (audio) audio.playWhoosh();
            const inPlay = Boolean(lastFrame && lastFrame.phase === 'play');
            const effRealm = (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (lastFrame && lastFrame.realm) || 'angband';
            if (inPlay) {
                if (window.MenuRouter && typeof window.MenuRouter.route === 'function' && window.MenuRouter.route('Enter', lastFrame, effRealm)) {
                    updateTerminalToolbar(lastFrame);
                    if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                    return;
                }
                const scClass = (SC && typeof SC.classify === 'function' && lastFrame) ? SC.classify(lastFrame, effRealm, { decode: decodeHengbandText }) : null;
                const inSelectableList = Boolean(
                    (scClass && (scClass.mode === 'item-list' || scClass.mode === 'item-actions')) ||
                    (terminal && terminal.currentMode === 'item_prompt' && Array.isArray(terminal.selectableRegions) && terminal.selectableRegions.length > 0)
                );
                if (inSelectableList && terminal && typeof terminal.getSelectedKey === 'function') {
                    const selKey = terminal.getSelectedKey();
                    if (selKey) {
                        if (window.MenuRouter && typeof window.MenuRouter.route === 'function' && window.MenuRouter.route(selKey, lastFrame, effRealm)) {
                            updateTerminalToolbar(lastFrame);
                            if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                            return;
                        }
                        network.sendKey(selKey);
                        return;
                    }
                }
            }
            network.sendKey('enter');
        });
    }

    const termEscapeBtn = document.getElementById('btn-term-escape');
    if (termEscapeBtn) {
        termEscapeBtn.addEventListener('click', () => {
            if (audio) audio.unlock();
            cancelQuickBirth();
            if (audio) audio.playMenuNav();
            const inPlay = Boolean(lastFrame && lastFrame.phase === 'play' && (lastFrame.map || (lastFrame.player && lastFrame.player.name)));
            const screenText = (lastFrame && lastFrame.term && lastFrame.term.rows)
                ? lastFrame.term.rows.map(r => r.g || '').join('\n').toLowerCase()
                : '';
            const isReviewScreen = !inPlay && (screenText.includes("use as is") || screenText.includes("'y': use") ||
                                   screenText.includes("to start over") || screenText.includes("r to reroll") ||
                                   screenText.includes("reroll") || screenText.includes("'s' to start") ||
                                   screenText.includes("step back") || screenText.includes("any other key to continue"));
            const isTitleScreen = !inPlay && (screenText.includes('when the world is old') ||
                                              screenText.includes('press any key to continue') ||
                                              screenText.includes('rephial.org') ||
                                              screenText.includes('last battle be gathered'));
            if (isTitleScreen) {
                returnToMainMenu();
                return;
            }
            if (!inPlay) {
                if (birthReviewActive) {
                    returnToMainMenu();
                } else if (isReviewScreen) {
                    network.sendKey('s');
                } else {
                    // Send Escape to step back one question in character birth wizard
                    network.sendKey('escape');
                }
                return;
            }
            const effRealm = (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (lastFrame && lastFrame.realm) || 'angband';
            if (window.MenuRouter && typeof window.MenuRouter.route === 'function') {
                if (window.MenuRouter.route('escape', lastFrame, effRealm)) {
                    updateTerminalToolbar(lastFrame);
                    if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                    return;
                }
            }
            if (window.MenuRouter && typeof window.MenuRouter.clearPending === 'function') {
                window.MenuRouter.clearPending();
            }
            const ui = (lastFrame && lastFrame.ui) || {};
            if ((ui.overlay || 0) > 0 || !ui.awaiting_command || ui.more) {
                network.sendKey('escape');
            }
            forceTerminal = false;
            window.__manualTerminalOpen = false;
            updateViewMode(lastFrame);
        });
    }

    const termExitMenuBtn = document.getElementById('btn-term-exit-menu');
    if (termExitMenuBtn) {
        termExitMenuBtn.addEventListener('click', () => {
            if (audio) audio.unlock();
            cancelQuickBirth();
            if (audio) audio.playMenuNav();
            returnToMainMenu();
        });
    }

    // Unified Mobile Classic Touch Controller Dock (D-pad, Contextual Actions & Letters)
    const termTouchControls = document.getElementById('terminal-touch-controls');
    if (termTouchControls) {
        let lastActionTime = 0;
        let lastTouchEndTime = 0;
        let touchStartBtn = null;
        let touchStartX = 0;
        let touchStartY = 0;
        let touchMoved = false;
        const executeTouchAction = (btn, ev) => {
            if (!btn || btn.id === 'btn-birth-name-submit' || btn.id === 'btn-birth-name-rand') return;
            if (typeof btn.blur === 'function') btn.blur();
            const now = Date.now();
            if (now - lastActionTime < 140) return; // Debounce rapid physical button jitter
            lastActionTime = now;
            if (ev && ev.cancelable && ev.type !== 'click') ev.preventDefault();
            if (audio) audio.unlock();
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) {
                window.DeviceProfile.triggerHaptic('light');
            }
            const key = btn.dataset.key;
            const verb = btn.dataset.verb;
            if (!key && !verb) return;
            if (verb) {
                if (verb === 'Escape' || verb === 'escape') {
                    if (window.MenuRouter && typeof window.MenuRouter.clearPending === 'function') {
                        window.MenuRouter.clearPending();
                        updateTerminalToolbar(lastFrame);
                        if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                        return;
                    }
                }
                if (window.MenuRouter && typeof window.MenuRouter.chooseVerb === 'function') {
                    window.MenuRouter.chooseVerb(verb);
                    updateTerminalToolbar(lastFrame);
                    return;
                }
            }
            // Letter Ribbon option buttons (e.g. [a], [b], [*]) must strictly pass their key directly
            if (btn.classList.contains('term-letter-btn')) {
                if (key === '10') {
                    network.sendKey('1');
                    network.sendKey('0');
                    return;
                }
                if (terminal && typeof terminal.setSelectedKey === 'function') {
                    terminal.setSelectedKey(key);
                }
                if (terminal && terminal.currentMode === 'store' && lastFrame && lastFrame.term && Array.isArray(lastFrame.term.rows)) {
                    const pRow0 = (lastFrame.term.rows[0] && lastFrame.term.rows[0].g) || '';
                    const isSubPrompt = /which item|examine which|inspect which|buy which|purchase which|sell which|drop which|how many|accept|何を買いますか|どれを売りますか|どれを調べますか|いくつ|どのアイテム/i.test(pRow0);
                    if (!isSubPrompt && /^[a-z]$/i.test(key)) {
                        terminal.render(lastFrame.term);
                        return;
                    }
                }
                const realm = (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (lastFrame && lastFrame.realm) || 'angband';
                if (window.MenuRouter && typeof window.MenuRouter.route === 'function') {
                    if (window.MenuRouter.route(key, lastFrame, realm)) {
                        updateTerminalToolbar(lastFrame);
                        if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                        return;
                    }
                }
                network.sendKey(key);
                return;
            }
            const effRealm = (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (lastFrame && lastFrame.realm) || 'angband';
            const inPlay = Boolean(lastFrame && lastFrame.phase === 'play');
            const rawTouchScreenText = (lastFrame && lastFrame.term && lastFrame.term.rows)
                ? lastFrame.term.rows.map(r => r.g || '').join('\n')
                : '';
            const screenText = (rawTouchScreenText + '\n' + decodeHengbandText(rawTouchScreenText)).toLowerCase();
            const bf = (SC && SC.birthFlags) ? SC.birthFlags(screenText, effRealm === 'hengband') : {};
            const isChoiceMenu = !inPlay && Boolean(bf.isChoiceMenu);
            const isNamePrompt = !inPlay && Boolean(bf.isNamePrompt);
            if ((key === 'up' || key === 'down') && terminal && typeof terminal.moveSelection === 'function') {
                const pending = (window.MenuRouter && typeof window.MenuRouter.getPending === 'function')
                    ? window.MenuRouter.getPending()
                    : null;
                const scClass = (SC && typeof SC.classify === 'function' && lastFrame)
                    ? SC.classify(lastFrame, effRealm, { decode: decodeHengbandText })
                    : null;
                const inSelectableList = Boolean(
                    (scClass && (scClass.mode === 'item-list' || scClass.mode === 'item-actions')) ||
                    (terminal.currentMode === 'item_prompt' && Array.isArray(terminal.selectableRegions) && terminal.selectableRegions.length > 0)
                );
                if ((pending && pending.step === 'chooser') || inSelectableList) {
                    const nextKey = terminal.moveSelection(key === 'up' ? -1 : 1);
                    if (nextKey) {
                        if (audio && typeof audio.playMenuNav === 'function') audio.playMenuNav();
                        updateTerminalToolbar(lastFrame);
                        return;
                    }
                }
            }
            if (key === 'enter' && inPlay) {
                if (window.MenuRouter && typeof window.MenuRouter.route === 'function') {
                    if (window.MenuRouter.route('Enter', lastFrame, effRealm)) {
                        updateTerminalToolbar(lastFrame);
                        if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                        return;
                    }
                }
                const scClass = (SC && typeof SC.classify === 'function' && lastFrame)
                    ? SC.classify(lastFrame, effRealm, { decode: decodeHengbandText })
                    : null;
                const inSelectableList = Boolean(
                    (scClass && (scClass.mode === 'item-list' || scClass.mode === 'item-actions')) ||
                    (terminal && terminal.currentMode === 'item_prompt' && Array.isArray(terminal.selectableRegions) && terminal.selectableRegions.length > 0)
                );
                if (inSelectableList && terminal && typeof terminal.getSelectedKey === 'function') {
                    const selKey = terminal.getSelectedKey();
                    if (selKey) {
                        if (window.MenuRouter && typeof window.MenuRouter.route === 'function' && window.MenuRouter.route(selKey, lastFrame, effRealm)) {
                            updateTerminalToolbar(lastFrame);
                            if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                            return;
                        }
                        network.sendKey(selKey);
                        return;
                    }
                }
            }
            if (key === 'toggle-3d' || (key === 'tab' && effRealm !== 'silq' && inPlay && !btn.classList.contains('term-ctx-btn'))) {
                // Return from Classic Mode to 3D View
                forceTerminal = false;
                window.__manualTerminalOpen = false;
                updateViewMode();
            } else if (key === 'toggle-run') {
                if (input && typeof input.toggleDpadRunMode === 'function') {
                    input.toggleDpadRunMode();
                }
                return;
            } else if (key === 'mainmenu') {
                cancelQuickBirth();
                if (audio) audio.playMenuNav();
                returnToMainMenu();
            } else if (key === 'escape') {
                if (window.MenuRouter && typeof window.MenuRouter.route === 'function') {
                    if (window.MenuRouter.route('escape', lastFrame, effRealm)) {
                        updateTerminalToolbar(lastFrame);
                        if (lastFrame && lastFrame.term) terminal.render(lastFrame.term);
                        return;
                    }
                }
                if (window.MenuRouter && typeof window.MenuRouter.clearPending === 'function') {
                    window.MenuRouter.clearPending();
                }
                cancelQuickBirth();
                network.sendKey('escape');
            } else if (key === 'enter' && birthReviewActive && !isChoiceMenu && !isNamePrompt) {
                confirmHeroBirth();
            } else if ((key === 'r' || key === 'R') && !inPlay && !isChoiceMenu && !isNamePrompt) {
                const isReviewScreen = screenText.includes("to start over") || screenText.includes("any other key to continue") ||
                                       screenText.includes("use as is") || screenText.includes("r to reroll") ||
                                       screenText.includes("'s' to start") || birthReviewActive;
                if (isReviewScreen) {
                    rerollHero();
                } else {
                    network.sendKey(key);
                }
            } else if ((key === 's' || key === 'S' || key === 'c' || key === 'C') && birthReviewActive && !isChoiceMenu && !isNamePrompt) {
                startCustomHeroCreation();
            } else if (key === 's' && !inPlay && !isChoiceMenu && !isNamePrompt) {
                cancelQuickBirth();
                network.sendKey('s');
            } else {
                // In terminal play mode, check if run toggle is active on directional keys
                const isRunMode = Boolean(input && input.dpadRunMode);
                const isPlayCommand = Boolean(lastFrame && lastFrame.phase === 'play' &&
                    (lastFrame.awaiting_command || (lastFrame.ui && lastFrame.ui.awaiting_command)) &&
                    (!lastFrame.ui || !lastFrame.ui.more) && (!lastFrame.ui || !lastFrame.ui.overlay));
                if (isRunMode && isPlayCommand) {
                    const dirDigits = {
                        'up': 8, 'down': 2, 'left': 4, 'right': 6,
                        'home': 7, 'pageup': 9, 'end': 1, 'pagedown': 3
                    };
                    const d = dirDigits[key];
                    if (d) {
                        if (dispatcher && typeof dispatcher.run === 'function') {
                            dispatcher.run({ keys: ['.', String(d)] });
                        } else {
                            network.sendKey('.');
                            network.sendKey(String(d));
                        }
                        return;
                    }
                }
                network.sendKey(key);
            }
        };
        // Touch handling with swipe rejection (allows scrolling ribbons and menus without false triggers)
        termTouchControls.addEventListener('touchstart', (ev) => {
            if (ev.touches && ev.touches.length === 1) {
                const touch = ev.touches[0];
                touchStartX = touch.clientX;
                touchStartY = touch.clientY;
                touchMoved = false;
                touchStartBtn = ev.target.closest('[data-key], [data-verb]');
            }
        }, { passive: true });
        termTouchControls.addEventListener('touchmove', (ev) => {
            if (ev.touches && ev.touches.length === 1) {
                const touch = ev.touches[0];
                const dx = Math.abs(touch.clientX - touchStartX);
                const dy = Math.abs(touch.clientY - touchStartY);
                if (dx > 10 || dy > 10) {
                    touchMoved = true;
                }
            }
        }, { passive: true });
        termTouchControls.addEventListener('touchend', (ev) => {
            lastTouchEndTime = Date.now();
            if (!touchMoved && touchStartBtn) {
                executeTouchAction(touchStartBtn, ev);
            }
            touchStartBtn = null;
            touchMoved = false;
        }, { passive: false });
        termTouchControls.addEventListener('touchcancel', () => {
            lastTouchEndTime = Date.now();
            touchStartBtn = null;
            touchMoved = false;
        }, { passive: true });
        // Click listener for desktop mouse interactions (strictly suppresses emulated touch clicks)
        termTouchControls.addEventListener('click', (ev) => {
            if (Date.now() - lastTouchEndTime < 500) {
                // Ignore synthetic emulated click from mobile touch
                return;
            }
            const btn = ev.target.closest('[data-key], [data-verb]');
            if (btn) {
                executeTouchAction(btn, ev);
            }
        });
        // Name submission handling for character creation
        const nameSubmitBtn = document.getElementById('btn-birth-name-submit');
        const nameRandBtn = document.getElementById('btn-birth-name-rand');
        const nameInput = document.getElementById('birth-name-input');
        const submitName = () => {
            if (!nameInput) return;
            const nameVal = nameInput.value.trim();
            if (audio) audio.playWhoosh();
            const curRealm = (typeof getActiveRealm === 'function') ? getActiveRealm() : activeRealm;
            if (!nameVal) {
                network.sendKey('enter');
                nameInput.blur();
                return;
            }
            let curTermName = '';
            if (lastFrame && lastFrame.term && Array.isArray(lastFrame.term.rows)) {
                for (let rIdx = 0; rIdx < Math.min(6, lastFrame.term.rows.length); rIdx++) {
                    const rowTxt = (lastFrame.term.rows[rIdx] && lastFrame.term.rows[rIdx].g) || '';
                    const nm = rowTxt.match(/\bName\s*:\s*([A-Za-z0-9_\-']+)/i);
                    if (nm && nm[1]) { curTermName = nm[1].trim(); break; }
                }
            }
            if (curTermName && curTermName === nameVal) {
                network.sendKey('enter');
                nameInput.blur();
                return;
            }
            if (curRealm !== 'silq') {
                network.sendKey('C-u');
            }
            const clearCount = Math.max(24, Math.min(48, (curTermName ? curTermName.length : 31) + 6));
            for (let i = 0; i < clearCount; i++) {
                network.sendKey('backspace');
            }
            for (const ch of nameVal) {
                network.sendKey(ch);
            }
            network.sendKey('enter');
            nameInput.blur();
        };
        if (nameSubmitBtn) {
            nameSubmitBtn.addEventListener('click', (e) => {
                e.preventDefault();
                submitName();
            });
        }
        if (nameRandBtn) {
            nameRandBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const curRealm = (typeof getActiveRealm === 'function') ? getActiveRealm() : activeRealm;
                if (curRealm === 'silq') {
                    if (audio) audio.playWhoosh();
                    network.sendKey('tab');
                    network.sendKey('enter');
                    if (nameInput) nameInput.blur();
                    return;
                }
                const fantasyNames = ['Aegnor', 'Beleg', 'Celegorm', 'Daeron', 'Ecthelion', 'Fingolfin', 'Galdor', 'Hador', 'Idril', 'Luthien', 'Mablung', 'Nimrodel', 'Orodreth', 'Turgon', 'Voronwe'];
                const chosen = fantasyNames[Math.floor(Math.random() * fantasyNames.length)];
                if (nameInput) nameInput.value = chosen;
                submitName();
            });
        }
        if (nameInput) {
            nameInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    submitName();
                }
            });
        }
    }

    // Draggable and Resizable Windows Coordinator (Minimap, Message Log, and Living Chronicle)
    function setupDraggableAndResizableWindows() {
        try {
            if (localStorage.getItem('angband3d_hud_v1321_clean') !== '1') {
                ['angband_map_pos', 'angband_map_size', 'angband_msg_pos', 'angband_msg_size', 'angband_chronicle_pos', 'angband_chronicle_size', 'angband_char_size', 'angband_deck_size', 'angband3d_hud_layout_v2'].forEach(k => localStorage.removeItem(k));
                localStorage.setItem('angband3d_hud_v1301_clean', '1');
                localStorage.setItem('angband3d_hud_v1321_clean', '1');
            }
        } catch (_) {}

        const isDesktopFloatingEnv = () => {
            if (typeof window === 'undefined') return true;
            if (document.documentElement && document.documentElement.classList.contains('yasd-handheld')) return false;
            return (window.innerWidth || 1280) > 900 && (window.innerHeight || 720) > 500;
        };

        const getEffectiveScale = (el) => {
            if (!el) return 1;
            const ow = el.offsetWidth;
            if (!ow || ow < 1) {
                const raw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-scale'));
                return (Number.isFinite(raw) && raw > 0.25 && raw < 3.0) ? raw : 1;
            }
            const rw = el.getBoundingClientRect().width;
            if (!rw || rw < 1) return 1;
            const ratio = rw / ow;
            return (Number.isFinite(ratio) && ratio > 0.25 && ratio < 3.0) ? ratio : 1;
        };

        const mapWin = document.getElementById('minimap-container');
        const msgWin = document.getElementById('message-feed-window');
        const chronicleWin = document.getElementById('chronicle-window');
        const charWin = document.getElementById('char-panel');
        const deckWin = document.getElementById('hud-center-column');
        const floatingControllers = [];
        let topFloatingZ = 28;

        const bringFloatingWindowToFront = (winEl) => {
            if (!winEl) return;
            topFloatingZ += 1;
            if (topFloatingZ > 38) {
                const peers = [mapWin, msgWin, chronicleWin].filter(el => el && el !== winEl);
                peers.sort((a, b) => (parseInt(a.style.zIndex || '24', 10) || 24) - (parseInt(b.style.zIndex || '24', 10) || 24));
                peers.forEach((el, idx) => { el.style.zIndex = String(24 + idx); });
                topFloatingZ = 27;
            }
            winEl.style.zIndex = String(topFloatingZ);
        };

        const pinWindowTopLeft = (winEl) => {
            if (!winEl) return;
            const rect = winEl.getBoundingClientRect();
            winEl.dataset.customPos = '1';
            winEl.style.position = 'fixed';
            winEl.style.right = 'auto';
            winEl.style.bottom = 'auto';
            winEl.style.margin = '0';
            winEl.style.left = `${Math.round(rect.left)}px`;
            winEl.style.top = `${Math.round(rect.top)}px`;
        };

        const makeWindowDraggableAndResizable = (winEl, headerEl, resizeHandleEl, storageKey, onResize, limits = {}) => {
            if (!winEl) return;
            const minW = limits.minW || 180;
            const minH = limits.minH || 100;
            const maxCapW = limits.maxW || 1600;
            const maxCapH = limits.maxH || 1200;

            const applySavedState = () => {
                if (!isDesktopFloatingEnv()) return;
                const vw = window.innerWidth || 1280;
                const vh = window.innerHeight || 720;
                const scale = getEffectiveScale(winEl);
                try {
                    const savedSize = localStorage.getItem(storageKey + '_size');
                    if (savedSize) {
                        const sz = JSON.parse(savedSize);
                        if (typeof sz.width === 'number' && typeof sz.height === 'number') {
                            const maxAvailW = Math.min(maxCapW, Math.max(minW, Math.floor((vw - 16) / scale)));
                            const maxAvailH = Math.min(maxCapH, Math.max(minH, Math.floor((vh - 56) / scale)));
                            const w = Math.max(minW, Math.min(maxAvailW, Math.round(sz.width)));
                            const h = Math.max(minH, Math.min(maxAvailH, Math.round(sz.height)));
                            winEl.dataset.customSize = '1';
                            winEl.style.maxWidth = 'none';
                            winEl.style.maxHeight = 'none';
                            if (onResize) {
                                onResize(w, h);
                            } else {
                                winEl.style.width = `${w}px`;
                                winEl.style.height = `${h}px`;
                            }
                        }
                    }
                } catch (_) {}
                try {
                    const savedPos = localStorage.getItem(storageKey + '_pos');
                    if (savedPos) {
                        const pos = JSON.parse(savedPos);
                        if (typeof pos.left === 'number' && typeof pos.top === 'number') {
                            const visW = Math.max(80, Math.round((winEl.offsetWidth || minW) * scale));
                            const visH = Math.max(60, Math.round((winEl.offsetHeight || minH) * scale));
                            const maxLeft = Math.max(6, vw - Math.min(visW, vw - 12) - 6);
                            const maxTop = Math.max(44, vh - Math.min(visH, vh - 50) - 6);
                            winEl.dataset.customPos = '1';
                            winEl.style.position = 'fixed';
                            winEl.style.right = 'auto';
                            winEl.style.bottom = 'auto';
                            winEl.style.margin = '0';
                            winEl.style.left = `${Math.round(Math.max(6, Math.min(pos.left, maxLeft)))}px`;
                            winEl.style.top = `${Math.round(Math.max(44, Math.min(pos.top, maxTop)))}px`;
                        }
                    }
                } catch (_) {}
            };

            const resetSingleWindow = () => {
                delete winEl.dataset.customPos;
                delete winEl.dataset.customSize;
                ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'maxWidth', 'maxHeight', 'margin', 'zIndex'].forEach((prop) => {
                    winEl.style[prop] = '';
                });
                winEl.classList.remove('window-minimized', 'minimized', 'minimap-narrow');
                try {
                    localStorage.removeItem(storageKey + '_pos');
                    localStorage.removeItem(storageKey + '_size');
                } catch (_) {}
                if (storageKey === 'angband_map' && hud && typeof hud.applyMinimapSize === 'function') {
                    hud.applyMinimapSize();
                } else if (storageKey === 'angband_msg') {
                    const minBtn = document.getElementById('btn-msg-minimize');
                    if (minBtn) minBtn.textContent = '−';
                    if (window.__syncMsgDockBottom) window.__syncMsgDockBottom();
                } else if (storageKey === 'angband_chronicle') {
                    const expBtn = document.getElementById('btn-chronicle-expand');
                    if (expBtn) { expBtn.textContent = '−'; expBtn.title = 'Minimize / Shade Tome'; }
                }
            };

            applySavedState();
            floatingControllers.push({ el: winEl, applySavedState });

            winEl.addEventListener('pointerdown', () => {
                if (isDesktopFloatingEnv()) bringFloatingWindowToFront(winEl);
            }, { passive: true });

            if (headerEl) {
                headerEl.style.touchAction = 'none';
                let isPending = false;
                let isDragging = false;
                let startX = 0, startY = 0;
                let initialLeft = 0, initialTop = 0;
                let visW = 0, visH = 0;
                let activePointerId = null;

                headerEl.addEventListener('pointerdown', (e) => {
                    if (e.button !== undefined && e.button !== 0) return;
                    if (!isDesktopFloatingEnv()) return;
                    if (e.target && e.target.closest('button, input, select, a, kbd, .minimap-hint')) return;
                    bringFloatingWindowToFront(winEl);
                    isPending = true;
                    isDragging = false;
                    activePointerId = e.pointerId;
                    startX = e.clientX;
                    startY = e.clientY;
                    const rect = winEl.getBoundingClientRect();
                    initialLeft = rect.left;
                    initialTop = rect.top;
                    visW = rect.width || winEl.offsetWidth || minW;
                    visH = rect.height || winEl.offsetHeight || minH;
                    try { headerEl.setPointerCapture(e.pointerId); } catch (_) {}
                });

                headerEl.addEventListener('pointermove', (e) => {
                    if ((!isPending && !isDragging) || (activePointerId !== null && e.pointerId !== activePointerId)) return;
                    const dx = e.clientX - startX;
                    const dy = e.clientY - startY;
                    if (isPending) {
                        if (Math.hypot(dx, dy) < 3) return;
                        isPending = false;
                        isDragging = true;
                        winEl.classList.add('hud-window-interacting');
                        pinWindowTopLeft(winEl);
                        const rect = winEl.getBoundingClientRect();
                        visW = rect.width || visW;
                        visH = rect.height || visH;
                        headerEl.style.cursor = 'grabbing';
                    }
                    if (!isDragging) return;
                    e.preventDefault();
                    const vw = window.innerWidth || 1280;
                    const vh = window.innerHeight || 720;
                    const maxLeft = Math.max(6, vw - Math.min(visW, vw - 12) - 6);
                    const maxTop = Math.max(44, vh - Math.min(visH, vh - 50) - 6);
                    const newLeft = Math.max(6, Math.min(maxLeft, initialLeft + dx));
                    const newTop = Math.max(44, Math.min(maxTop, initialTop + dy));
                    winEl.style.left = `${Math.round(newLeft)}px`;
                    winEl.style.top = `${Math.round(newTop)}px`;
                });

                const finishDrag = (e) => {
                    if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                    if (isDragging) {
                        isDragging = false;
                        winEl.classList.remove('hud-window-interacting');
                        headerEl.style.cursor = 'grab';
                        const rect = winEl.getBoundingClientRect();
                        try {
                            localStorage.setItem(storageKey + '_pos', JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) }));
                        } catch (_) {}
                    }
                    isPending = false;
                    activePointerId = null;
                };
                headerEl.addEventListener('pointerup', finishDrag);
                headerEl.addEventListener('pointercancel', finishDrag);

                headerEl.addEventListener('dblclick', (e) => {
                    if (e.target && e.target.closest('button, input, select, a, kbd, .minimap-hint')) return;
                    if (!isDesktopFloatingEnv()) return;
                    e.stopPropagation();
                    resetSingleWindow();
                });
            }

            if (resizeHandleEl) {
                resizeHandleEl.style.touchAction = 'none';
                resizeHandleEl.addEventListener('pointerdown', (e) => {
                    if (e.button !== undefined && e.button !== 0) return;
                    if (!isDesktopFloatingEnv()) return;
                    e.preventDefault();
                    e.stopPropagation();
                    winEl.classList.add('hud-window-interacting');
                    bringFloatingWindowToFront(winEl);
                    pinWindowTopLeft(winEl);

                    const scale = getEffectiveScale(winEl);
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const initialCssW = winEl.offsetWidth || Math.round(winEl.getBoundingClientRect().width / scale);
                    const initialCssH = winEl.offsetHeight || Math.round(winEl.getBoundingClientRect().height / scale);
                    const pinnedLeft = parseFloat(winEl.style.left) || winEl.getBoundingClientRect().left;
                    const pinnedTop = parseFloat(winEl.style.top) || winEl.getBoundingClientRect().top;

                    winEl.dataset.customSize = '1';
                    winEl.style.maxWidth = 'none';
                    winEl.style.maxHeight = 'none';
                    let isResizing = true;
                    const pid = e.pointerId;
                    try { resizeHandleEl.setPointerCapture(pid); } catch (_) {}

                    const onPointerMove = (ev) => {
                        if (!isResizing || (ev.pointerId !== undefined && ev.pointerId !== pid)) return;
                        ev.preventDefault();
                        const vw = window.innerWidth || 1280;
                        const vh = window.innerHeight || 720;
                        const maxAvailW = Math.min(maxCapW, Math.max(minW, Math.floor((vw - pinnedLeft - 8) / scale)));
                        const maxAvailH = Math.min(maxCapH, Math.max(minH, Math.floor((vh - pinnedTop - 8) / scale)));
                        const rawW = initialCssW + (ev.clientX - startX) / scale;
                        const rawH = initialCssH + (ev.clientY - startY) / scale;
                        const newCssW = Math.round(Math.max(minW, Math.min(maxAvailW, rawW)));
                        const newCssH = Math.round(Math.max(minH, Math.min(maxAvailH, rawH)));
                        if (onResize) {
                            onResize(newCssW, newCssH);
                        } else {
                            winEl.style.width = `${newCssW}px`;
                            winEl.style.height = `${newCssH}px`;
                        }
                    };

                    const onPointerUp = (ev) => {
                        if (!isResizing || (ev && ev.pointerId !== undefined && ev.pointerId !== pid)) return;
                        isResizing = false;
                        winEl.classList.remove('hud-window-interacting');
                        window.removeEventListener('pointermove', onPointerMove);
                        window.removeEventListener('pointerup', onPointerUp);
                        window.removeEventListener('pointercancel', onPointerUp);
                        const rect = winEl.getBoundingClientRect();
                        const finalW = Math.round(parseFloat(winEl.style.width) || winEl.offsetWidth || (rect.width / scale));
                        const finalH = Math.round(parseFloat(winEl.style.height) || winEl.offsetHeight || (rect.height / scale));
                        try {
                            localStorage.setItem(storageKey + '_pos', JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) }));
                            localStorage.setItem(storageKey + '_size', JSON.stringify({ width: finalW, height: finalH }));
                        } catch (_) {}
                    };
                    window.addEventListener('pointermove', onPointerMove);
                    window.addEventListener('pointerup', onPointerUp);
                    window.addEventListener('pointercancel', onPointerUp);
                });
            }
        };

        // Initialize Minimap, Message Feed, and Living Chronicle Drag & Resize
        makeWindowDraggableAndResizable(
            mapWin,
            document.getElementById('minimap-header'),
            document.getElementById('map-resize-handle'),
            'angband_map',
            (w, h) => {
                if (hud && typeof hud.setCustomMinimapSize === 'function') {
                    hud.setCustomMinimapSize(w, h);
                }
            },
            { minW: 180, minH: 196, maxW: 640, maxH: 640 }
        );
        makeWindowDraggableAndResizable(
            msgWin,
            document.getElementById('message-feed-header'),
            document.getElementById('msg-resize-handle'),
            'angband_msg',
            null,
            { minW: 248, minH: 92, maxW: 1200, maxH: 900 }
        );
        makeWindowDraggableAndResizable(
            chronicleWin,
            document.getElementById('chronicle-header'),
            document.getElementById('chronicle-resize-handle'),
            'angband_chronicle',
            null,
            { minW: 300, minH: 220, maxW: 1100, maxH: 1100 }
        );

        // Universal Minimize / Shade, Hide & Resize for HUD Components
        const wireShadeToggle = (btnId, winEl) => {
            const btn = document.getElementById(btnId);
            if (!btn || !winEl) return;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const shaded = winEl.classList.toggle('window-minimized');
                btn.textContent = shaded ? '+' : '−';
                btn.title = shaded ? 'Expand Panel' : 'Minimize / Shade Panel';
            });
        };
        wireShadeToggle('btn-msg-minimize', msgWin);
        wireShadeToggle('btn-char-minimize', charWin);
        const syncMsgDockBottom = () => {
            if (!msgWin || !deckWin) return;
            if (!isDesktopFloatingEnv()) {
                msgWin.style.removeProperty('bottom');
                return;
            }
            if (msgWin.dataset.customPos === '1' || msgWin.style.top) return;
            let hasCustomPos = false;
            try { hasCustomPos = Boolean(localStorage.getItem('angband_msg_pos')); } catch (_) {}
            if (hasCustomPos) return;
            const colRect = deckWin.getBoundingClientRect();
            if (colRect.height > 10 && colRect.top > 0) {
                const hudScale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-scale')) || 1;
                const scaledColH = Math.max(colRect.height, (deckWin.offsetHeight || 0) * hudScale);
                const colBottomGap = Math.max(8, window.innerHeight - colRect.bottom);
                const effectiveTop = Math.min(colRect.top, window.innerHeight - colBottomGap - scaledColH);
                const bottomOffset = Math.ceil(window.innerHeight - effectiveTop + 14);
                msgWin.style.bottom = `${Math.max(146, bottomOffset)}px`;
            }
        };
        window.__syncMsgDockBottom = syncMsgDockBottom;
        if (typeof ResizeObserver !== 'undefined' && deckWin) {
            new ResizeObserver(syncMsgDockBottom).observe(deckWin);
        }
        window.addEventListener('resize', syncMsgDockBottom, { passive: true });
        syncMsgDockBottom();

        const wireTopToggle = (topBtnId, winEl) => {
            const topBtn = document.getElementById(topBtnId);
            if (!topBtn || !winEl) return;
            const syncTopBtn = () => {
                const hidden = winEl.classList.contains('hud-panel-hidden');
                topBtn.classList.toggle('panel-off', hidden);
                topBtn.classList.toggle('is-panel-open', !hidden);
                topBtn.setAttribute('aria-pressed', String(!hidden));
            };
            topBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!winEl.classList.contains('hud-panel-hidden') && winEl.classList.contains('window-minimized')) {
                    winEl.classList.remove('window-minimized');
                    const minBtn = winEl.querySelector('.hud-win-ctrl-btn');
                    if (minBtn) minBtn.textContent = '−';
                    syncTopBtn();
                    return;
                }
                const hidden = winEl.classList.toggle('hud-panel-hidden');
                if (!hidden) winEl.classList.remove('window-minimized');
                syncTopBtn();
            });
            syncTopBtn();
        };
        wireTopToggle('btn-toggle-hero', charWin);
        wireTopToggle('btn-toggle-actions', deckWin);

        let wasNarrowFloating = !isDesktopFloatingEnv();
        const clampFloatingWindowsToViewport = () => {
            const vw = window.innerWidth || 1280;
            const vh = window.innerHeight || 720;
            if (!isDesktopFloatingEnv()) {
                wasNarrowFloating = true;
                [mapWin, msgWin, chronicleWin].forEach((el) => {
                    if (!el || !el.style) return;
                    ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'maxWidth', 'maxHeight', 'margin', 'zIndex'].forEach((prop) => {
                        el.style[prop] = '';
                    });
                    if (el === mapWin && el.classList) el.classList.remove('minimap-narrow');
                });
                return;
            }
            if (wasNarrowFloating) {
                wasNarrowFloating = false;
                floatingControllers.forEach(c => c.applySavedState());
                syncMsgDockBottom();
            }
            [mapWin, msgWin, chronicleWin].forEach((el) => {
                if (!el || !el.style) return;
                const scale = getEffectiveScale(el);
                if (el.dataset.customSize === '1') {
                    const maxCssW = Math.max(180, Math.floor((vw - 16) / scale));
                    const maxCssH = Math.max(92, Math.floor((vh - 56) / scale));
                    if (el === mapWin && hud && typeof hud.setCustomMinimapSize === 'function') {
                        const curW = parseFloat(el.style.width) || el.offsetWidth;
                        const curH = el.offsetHeight;
                        if (curW > maxCssW || curH > maxCssH) {
                            hud.setCustomMinimapSize(Math.min(curW, maxCssW), Math.min(curH, maxCssH));
                        }
                    } else {
                        const curW = parseFloat(el.style.width);
                        const curH = parseFloat(el.style.height);
                        if (Number.isFinite(curW) && curW > maxCssW) el.style.width = `${maxCssW}px`;
                        if (Number.isFinite(curH) && curH > maxCssH) el.style.height = `${maxCssH}px`;
                    }
                }
                if (!el.style.left) return;
                const rect = el.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                const curLeft = parseFloat(el.style.left) || rect.left;
                const curTop = parseFloat(el.style.top) || rect.top;
                const maxLeft = Math.max(6, vw - rect.width - 6);
                const maxTop = Math.max(44, vh - rect.height - 6);
                const clampedLeft = Math.max(6, Math.min(maxLeft, curLeft));
                const clampedTop = Math.max(44, Math.min(maxTop, curTop));
                el.style.left = `${Math.round(clampedLeft)}px`;
                el.style.top = `${Math.round(clampedTop)}px`;
            });
        };
        window.__clampFloatingWindows = clampFloatingWindowsToViewport;
        window.addEventListener('resize', clampFloatingWindowsToViewport, { passive: true });
        window.addEventListener('orientationchange', () => setTimeout(clampFloatingWindowsToViewport, 60), { passive: true });

        // Wire Width Resize Handle for Hero Status Panel (keeps height auto so drawer never clips)
        const charResize = document.getElementById('char-resize-handle');
        if (charResize && charWin) {
            try {
                const saved = localStorage.getItem('angband_char_size');
                if (saved) {
                    const sz = JSON.parse(saved);
                    if (sz.w) charWin.style.setProperty('--char-panel-w', `${Math.max(232, Math.min(380, sz.w))}px`);
                }
            } catch (_) {}
            let startX = 0, startW = 0, active = false;
            charResize.addEventListener('pointerdown', (e) => {
                e.stopPropagation();
                e.preventDefault();
                active = true;
                startX = e.clientX;
                startW = charWin.offsetWidth || charWin.getBoundingClientRect().width;
                try { charResize.setPointerCapture(e.pointerId); } catch (_) {}
            });
            charResize.addEventListener('pointermove', (e) => {
                if (!active) return;
                const scale = getEffectiveScale(charWin);
                const nw = Math.round(Math.max(232, Math.min(380, startW + (e.clientX - startX) / scale)));
                charWin.style.setProperty('--char-panel-w', `${nw}px`);
                try { localStorage.setItem('angband_char_size', JSON.stringify({ w: nw })); } catch (_) {}
            });
            const endCharResize = () => { active = false; };
            charResize.addEventListener('pointerup', endCharResize);
            charResize.addEventListener('pointercancel', endCharResize);
        }
    }
    setupDraggableAndResizableWindows();

    if (dungeon) dungeon.audio = audio;
    hud.audio = audio;

    // Initialize The Living Chronicle & Voiced Lorekeeper Coordinator (Web Client Only, Lazy-Loaded)
    let chronicleManager = null;
    let chroniclePendingResetName = null;
    let chronicleInitPromise = null;
    function ensureChronicleReady() {
        if (isApk || document.body.classList.contains('is-standalone')) return Promise.resolve(null);
        if (window.chronicleManager) return Promise.resolve(window.chronicleManager);
        if (!chronicleInitPromise) {
            chronicleInitPromise = (async () => {
                if (typeof ChronicleManager === 'undefined' && typeof window.__loadLazyBundle === 'function') {
                    await window.__loadLazyBundle('chronicle');
                }
                if (typeof ChronicleManager === 'undefined') return null;
                chronicleManager = new ChronicleManager();
                chronicleManager.init(dungeon, audio);
                window.chronicleManager = chronicleManager;
                if (activeRealm && typeof ChronicleGrounder !== 'undefined' && typeof ChronicleGrounder.getTraditionForRealm === 'function') {
                    const trad = ChronicleGrounder.getTraditionForRealm(activeRealm);
                    chronicleManager.tradition = trad;
                    if (chronicleManager.audio && chronicleManager.audio.setTradition) chronicleManager.audio.setTradition(trad);
                    if (chronicleManager.audio && chronicleManager.audio.setRealm) chronicleManager.audio.setRealm(activeRealm);
                    if (chronicleManager.updateTraditionBadge) chronicleManager.updateTraditionBadge();
                }
                if (chroniclePendingResetName !== null && typeof chronicleManager.resetForNewCharacter === 'function') {
                    chronicleManager.resetForNewCharacter({ name: chroniclePendingResetName });
                    chroniclePendingResetName = null;
                }
                if (lastFrame && typeof chronicleManager.onFrame === 'function') {
                    chronicleManager.onFrame(lastFrame);
                }
                return chronicleManager;
            })().catch(() => null);
        }
        return chronicleInitPromise;
    }
    window.dungeon = dungeon;
    if (isApk) {
        const tomeBtn = document.getElementById('btn-toggle-chronicle');
        if (tomeBtn) tomeBtn.style.display = 'none';
        const tomeWin = document.getElementById('chronicle-window');
        if (tomeWin) tomeWin.style.display = 'none';
    } else if (typeof ChronicleManager !== 'undefined') {
        ensureChronicleReady();
    } else {
        ['btn-toggle-chronicle', 'btn-pause-chronicle'].forEach((id) => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.addEventListener('click', (e) => {
                    if (window.chronicleManager) return;
                    e.preventDefault();
                    ensureChronicleReady().then((cm) => { if (cm && cm.toggleWindow) cm.toggleWindow(); });
                });
            }
        });
    }

    let lastFrame = null;
    let lastScreenModel = null;
    let lastSpells = [];
    const input = new InputController(network, dungeon, terminal, audio, toggleTerminalView);

    let dispatcher = null;
    if (typeof CommandDispatcher !== 'undefined') {
        dispatcher = new CommandDispatcher({
            sendKey: (k) => network && network.sendKey(k),
            getRealm: () => (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || 'angband',
            getLastFrame: () => lastFrame,
            allowUnwindPrompt: true,
            ScreenModel: (typeof ScreenContext !== 'undefined' && ScreenContext.ScreenModel) || null,
            ActionCatalog: (typeof ActionCatalog !== 'undefined') ? ActionCatalog : null,
            onToast: (msg) => (typeof showRealmToast === 'function') ? showRealmToast(msg) : null
        });
    }

    const promptMirror = (typeof PromptMirror !== 'undefined') ? ((typeof PromptMirror === 'function') ? new PromptMirror() : PromptMirror) : null;
    const itemSheet = (typeof ItemSheet !== 'undefined') ? ((typeof ItemSheet === 'function') ? new ItemSheet() : ItemSheet) : null;
    const entityMenu = (typeof EntityMenu !== 'undefined') ? ((typeof EntityMenu === 'function') ? new EntityMenu() : EntityMenu) : null;
    const gamepad = (typeof GamepadController !== 'undefined') ? new GamepadController() : null;
    const radialMenu = (typeof RadialMenu !== 'undefined') ? new RadialMenu() : null;

    if (typeof window !== 'undefined') {
        window.promptMirror = promptMirror;
        window.itemSheet = itemSheet;
        window.entityMenu = entityMenu;
        window.gamepad = gamepad;
        window.radialMenu = radialMenu;
    }

    window.__app = {
        network,
        dispatcher,
        promptMirror,
        itemSheet,
        entityMenu,
        gamepad,
        radialMenu,
        generateHeroName: (r, l) => generateHeroName(r, l),
        get realm() { return (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || 'angband'; },
        get lastScreenModel() { return lastScreenModel; },
        get lastSpells() { return lastSpells; },
        set lastSpells(v) { lastSpells = v; },
        get dungeon() { return dungeon; },
        set dungeon(v) { dungeon = v; },
        hud,
        terminal,
        input,
        audio,
        startGame,
        setEngineMode,
        getEngineMode: () => engineMode,
        isApk,
        isForceTerminal: () => forceTerminal,
        setForceTerminal,
        toggleTerminalView,
        cancelQuickBirth,
        confirmHeroBirth,
        finalizeHeroBirth,
        rerollHero,
        startCustomHeroCreation,
        startNewRandomHero,
        switchRealmAndReroll,
        returnToMainMenu: () => returnToMainMenu(),
        reloadLastSave: () => reloadLastSave(),
        get inPlay() { return currentPhase === 'play'; },
        isBirthReviewActive: () => birthReviewActive,
        get lastFrame() { return lastFrame; },
        set lastFrame(v) { lastFrame = v; },
        getLastFrame: () => lastFrame,
        showRealmSelector,
        hideRealmSelector,
        showCommandPalette,
        hideCommandPalette,
        toggleItemSheet: (invokerEl) => itemSheet && typeof itemSheet.toggle === 'function' ? itemSheet.toggle(lastFrame, (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm), invokerEl) : null,
        getActiveRealm,
        setActiveRealm,
        selectRealm,
        cycleRealm,
        showRealmToast,
        syncAudioUI: () => syncAudioUI(),
        resumeGame: () => resumeGame(),
        toggleLanguageMode,
        getLanguageMode,
        startNewRyodGame: async (slotName, bp, autoBirth = true) => {
            await ensureRyodForgeReady();
            if (appState === 'game') {
                try {
                    if (network && typeof network.saveAndDisconnect === 'function' && currentPhase === 'play') {
                        await network.saveAndDisconnect();
                    } else if (network && typeof network.leaveSession === 'function') {
                        network.leaveSession({ discard: true });
                    } else if (network && typeof network.disconnect === 'function') {
                        network.disconnect();
                    }
                } catch (_) {}
                appState = 'mainMenu';
            }
            if (bp && window.RyodForge) window.RyodForge.applyBlueprintToRuntime(bp);
            setActiveRealm('ryod');
            updateRealmUI();
            startGame({
                charName: slotName || 'Adventurer',
                saveFile: slotName || 'Adventurer',
                realm: 'ryod',
                isNew: true,
                autoBirth: Boolean(autoBirth)
            });
        },
        openRyodForge: async () => { await ensureRyodForgeReady(); return window.RyodForge && typeof window.RyodForge.open === 'function' ? window.RyodForge.open() : null; },
        setLanguageMode
    };
    let appState = 'splash';
    let guidePreviousState = 'mainMenu';
    let loadPreviousState = 'mainMenu';
    let selectedMenuIndex = 0;
    let selectedPauseIndex = 0;
    let selectedSaveIndex = 0;
    let loadedSaves = [];
    let latestSave = null;
    let lastEnteredShopTile = null;

    // DOM Elements for Intro & Modals
    const splashOverlay = document.getElementById('splash-overlay');
    const mainMenuOverlay = document.getElementById('main-menu-overlay');
    const guideModal = document.getElementById('guide-modal');
    const guideTabs = document.querySelectorAll('.guide-tab');
    const guideContents = document.querySelectorAll('.guide-tab-content');
    const menuOptionBtns = document.querySelectorAll('#main-menu-options .menu-option-btn');

    const loadModal = document.getElementById('load-modal');
    const loadSaveList = document.getElementById('load-save-list');
    const btnLoadBack = document.getElementById('btn-load-back');

    const pauseModal = document.getElementById('pause-modal');
    const pauseCharDisplay = document.getElementById('pause-char-display');
    const pauseOptionBtns = document.querySelectorAll('#pause-menu-options .menu-option-btn');
    const demoModal = document.getElementById('demo-modal');
    const realmModal = document.getElementById('realm-selector-modal');
    const cmdPaletteModal = document.getElementById('command-palette-modal');
    let realmPreviousState = 'mainMenu';
    let cmdPalettePreviousState = 'game';

    // Queue Modal DOM Elements
    const queueModal = document.getElementById('queue-modal');
    const queuePosNum = document.getElementById('queue-pos-num');
    const queueTotalNum = document.getElementById('queue-total-num');
    const queueActiveCount = document.getElementById('queue-active-count');
    const queueLoreText = document.getElementById('queue-lore-text');
    const btnQueueCancel = document.getElementById('btn-queue-cancel');

    // Rotating Realm-Specific Lore & Tactical Tips for Queue Screen
    const REALM_QUEUE_TIPS = {
        nethack: [
            "BUC Beatitude: Every item is Blessed, Uncursed, or Cursed. Drop items on a co-aligned High Altar or let your pet walk over them before equipping!",
            "Engrave Elbereth: Press [E] and write 'Elbereth' in the dust (or burn it with a wand of fire/digging) to make most adjacent monsters flee.",
            "Corpse Intrinsics: Eat fresh Floating Eye corpses [e] for Telepathy, and Fire/Frost/Poison creatures to gain permanent elemental resistances.",
            "Sacred Prayer: Invoke [#pray] only in mortal peril (<15% HP, Weak/Fainting from hunger, or petrification) and wait 1,000+ turns between prayers.",
            "Excalibur & Dipping: Lawful heroes at XL5+ can [#dip] a long sword into fountains for a chance to draw the artifact blade Excalibur!"
        ],
        dcss: [
            "Manual Skill Focus: Press [m] and switch to Manual training [/]. Focus on your primary weapon skill to Mindelay first, backed by Fighting.",
            "Ecumenical Pantheon: Claim a God early in the Ecumenical Temple (D:4–D:7)! Press [^] to inspect piety and [a] to invoke divine abilities.",
            "Golden Branch Order: Dungeon (D:1–11) -> Lair (L:1–5) -> Orc (1–2) -> Dungeon (D:12–15) -> Two Lair Rune Branches -> Vaults (V:1–4) -> Depths -> Zot!",
            "Three-Staircase Rule: Every DCSS floor has 3 up and 3 down staircases. Pull dangerous packs upstairs so only adjacent monsters follow you!",
            "Auto-Explore & Tab Discipline: Press [o] to auto-explore, but stop pressing [Tab] the moment a unique monster or pack enters line of sight."
        ],
        angband: [
            "Corridor Funneling: Never fight multiple monsters in open rooms where they can surround you! Retreat into a 1-tile corridor so foes engage you one by one.",
            "Speed is King: Speed is multiplicative in Angband. At +10 speed you take two actions for every single normal monster turn.",
            "Emergency Escapes: Always keep at least 5 Scrolls of Phase Door and 3 Scrolls of Teleportation in your pack. Fleeing at 30% HP is essential.",
            "Word of Recall Timing: Scrolls of Word of Recall take 15–25 turns to activate. Read [r] it while still healthy in a safe corridor!",
            "Base 5 Resistances: Cover Acid, Electricity, Fire, Cold, and Poison resistance plus Free Action before diving past Depth 30 (1500ft)."
        ],
        brogue: [
            "Zero XP Levels: Brogue has no experience levels! Your entire build is shaped by Scrolls of Enchantment [r] and Potions of Strength/Life [q].",
            "Treasure Vault Swapping: You may take 1 item from each Treasure Vault—and you can return to that vault anytime later to swap it for another item!",
            "Trial Identification: Carry unknown potions and scrolls until your pack is full, then test-use them on a cleared floor near water and outside gas.",
            "Captive Allies: Step on pressure plates to free chained monsters—they become loyal companions that fight alongside you through the depths.",
            "Gas & Terrain Warfare: Lure monsters into paralytic or confusion gas traps, or ignite bog gas with a Staff of Firebolt for massive explosions!"
        ],
        rogue: [
            "The 1980 Food Clock: Hunger is relentless in Classic Rogue. Search [s] quickly, don't linger on cleared floors, and watch ring hunger drain!",
            "Aquator Rust Defense: Aquators ('A') never deal HP damage, but rust metal armor! Wear Leather Armor or unequip [T] metal mail before fighting them.",
            "Scroll of Scare Monster Trick: NEVER read [r] a Scroll of Scare Monster! Drop [d] it on the floor and stand on it—no monster can attack you there.",
            "26 Floors to Yendor: Descend to Level 26, claim the Amulet of Yendor, and fight your way back up to Level 1 to win.",
            "Doorway Bottlenecks: Fight Centaurs, Trolls, and Griffins in 1-tile room doorways so you are never flanked in open chambers."
        ],
        silq: [
            "The Silmaril Heist: Descend to 1,000ft, slay Carcharoth, wrest the Knife Angrist, cut a Silmaril from Morgoth's Crown, and escape to the surface!",
            "Stealth & Song: There are no spellbooks or shops in Sil-Q. Press [s] to weave Songs of Power and [Tab] to invest XP into your 8 Skill Trees.",
            "Subterranean Forges: Press [0] when standing on an ancient Forge to craft custom weapons, armor, and rings using your Smithing skill.",
            "Remove vs Read: In Sil-Q, [w] wields/wears equipment and [r] REMOVES equipment! Use [u] to use staves and [p] to blow horns.",
            "Wound Thresholds & Grace: Protection armor rolls XdY damage reduction every hit, while Grace (GRA) fuels your Songs, Will, and Smithing."
        ],
        frogcomposband: [
            "Overland Wilderness: Press [O] or [<] at town borders to enter the Overland Map and travel between Outpost, Morivant, Angwil, Telmora, and 15+ dungeons!",
            "Monster Races & Evolution: Play as a Dragon, Beholder, Lich, or Ring! Monster races evolve into stronger forms at experience level thresholds.",
            "Quests & Bounties: Press [Q] to check active Castle Quests, wilderness lairs, and monster bounties for guaranteed artifact rewards.",
            "Racial & Class Powers: Press [U] to invoke innate racial powers, Chaos Patron gifts, Warlock pacts, or Duelist techniques.",
            "Endgame Lords: Prepare Free Action, Confusion/Blindness resistance, and +20 Speed before facing Oberon (DL99) and the Serpent of Chaos (DL100)."
        ],
        hengband: [
            "Ten Magic Realms: Casters choose up to two realms (Life, Sorcery, Nature, Chaos, Death, Trump, Arcane, Craft, Daemon, Crusade). Press [m] to cast.",
            "Bushido & Ninjutsu: Press [U] to switch Samurai stances, weave Ninja Kawarimi/techniques, or channel Mindcrafter Psi and Mirror-Master arts.",
            "Four Towns & Arena: Press [O] on the surface to travel between Outpost, Telmora, Morivant, and Zul, or challenge the Monster Arena for prizes!",
            "Bilingual & Kanji Mode: Press [Alt+L] at any time to switch seamlessly between English, Bilingual (EN/漢), and pure Japanese Kanji.",
            "Serpent of Chaos: Fulfill Royal Quests [Q], defeat Oberon at DL99, and vanquish Jörmungandr, the Serpent of Chaos, at DL100!"
        ],
        ryod: [
            "Coherent World Spine: Every RYOD run binds a harmonious 3D Biome, 5-Act Mythic Story, Bestiary Faction, and Music Theme together.",
            "Active Powers & Monster Avatars: Press [m] or [M] to unleash Arcane Spells, First-Age Songs, Divine Miracles, Martial Stances, or Dragon/Vampire/Lich Avatar powers!",
            "Sanctuary Town (Depth 0): Pray [p] at the Temple Altar for healing & weapon blessing, trade gold with the Quartermaster, or ascend [<] from Depth 1 anytime.",
            "Persistent Pets & Captive Allies: Your starting companion and any chained allies you rescue follow you faithfully across every staircase!",
            "Portable Blueprints & Self-Hydrating Saves: Every SaveRYOD (.sav) file embeds its complete World Blueprint so your saves and worlds never desync."
        ]
    };
    const REALM_CHRONICLE_CHIPS = {
        nethack: [
            { label: 'Altars & BUC', query: 'How do altars and BUC beatitude work in NetHack?' },
            { label: 'Elbereth', query: 'How do I engrave Elbereth in NetHack?' },
            { label: 'Corpses', query: 'Which corpses give resistances and telepathy in NetHack?' },
            { label: 'Praying', query: 'When is it safe to pray or dip in NetHack?' },
            { label: 'Ascension', query: 'What is the full path to win and ascend in NetHack?' }
        ],
        dcss: [
            { label: 'Gods & Altars', query: 'How do gods, altars, and piety work in DCSS?' },
            { label: 'Skill Training', query: 'How should I train skills in DCSS?' },
            { label: 'Branch Order', query: 'What is the recommended branch and rune order in DCSS?' },
            { label: 'Runes & Zot', query: 'How do I get 3 Runes and the Orb of Zot?' },
            { label: 'Terminal', query: 'How does the classic terminal view work?' }
        ],
        angband: [
            { label: 'Quaff & Heal', query: 'How do I quaff potions and heal?' },
            { label: 'Town Shops', query: 'How do shops and the Home work in town?' },
            { label: 'Speed & Escapes', query: 'Why are speed and phase door scrolls so important?' },
            { label: 'Resistances', query: 'Which resistances do I need before deep levels?' },
            { label: 'Morgoth', query: 'How do I prepare for Sauron and Morgoth?' }
        ],
        brogue: [
            { label: 'Enchantment', query: 'How do Scrolls of Enchantment and builds work in Brogue?' },
            { label: 'Vaults', query: 'How do Treasure Vaults and item swapping work in Brogue?' },
            { label: 'Captive Allies', query: 'How do captive monster allies work in Brogue?' },
            { label: 'Lumenstones', query: 'How do I get the Amulet and Lumenstones in Brogue?' },
            { label: 'Terminal', query: 'How does the classic terminal view work?' }
        ],
        rogue: [
            { label: 'Food Clock', query: 'How do I manage food and hunger in Classic Rogue?' },
            { label: 'Aquator Rust', query: 'How do I protect my armor from Aquators in Rogue?' },
            { label: 'Scare Monster', query: 'How does the Scroll of Scare Monster trick work in Rogue?' },
            { label: 'Level 26 Amulet', query: 'How do I retrieve the Amulet of Yendor on Level 26?' },
            { label: 'Terminal', query: 'How does the classic terminal view work?' }
        ],
        silq: [
            { label: 'Songs of Power', query: 'How do Songs of Power work in Sil-Q?' },
            { label: 'Smithing', query: 'How do Forges and Smithing work in Sil-Q?' },
            { label: 'Skill Trees', query: 'How do the 8 Skill Trees and attributes work in Sil-Q?' },
            { label: 'Silmaril Heist', query: 'How do I cut a Silmaril from Morgoth in Sil-Q?' },
            { label: 'Wield & Remove', query: 'How do I equip and remove gear in Sil-Q?' }
        ],
        frogcomposband: [
            { label: 'Wilderness', query: 'How does the overland wilderness map work in FrogComposBand?' },
            { label: 'Monster Races', query: 'How do playable monster races and evolution work?' },
            { label: 'Powers [U]', query: 'How do racial and class powers work in FrogComposBand?' },
            { label: 'Quests [Q]', query: 'How do quests and bounties work in FrogComposBand?' },
            { label: 'Serpent of Chaos', query: 'How do I defeat Oberon and the Serpent of Chaos?' }
        ],
        hengband: [
            { label: 'Bushido & Powers', query: 'How do Samurai stances, Ninjutsu, and class powers work in Hengband?' },
            { label: 'Magic Realms', query: 'How do the 10 magic realms work in Hengband?' },
            { label: 'Towns & Quests', query: 'How do overland towns and quests work in Hengband?' },
            { label: 'Kanji / EN', query: 'How do I toggle English and Japanese Kanji mode?' },
            { label: 'Serpent of Chaos', query: 'How do I defeat Oberon and the Serpent of Chaos in Hengband?' }
        ],
        ryod: [
            { label: 'World Blueprint', query: 'What is the story, boss, and victory goal of this forged RYOD world?' },
            { label: 'Powers [m]', query: 'How do my active powers and monster avatar abilities work?' },
            { label: 'Pets & Allies', query: 'How do starting pets and captive allies work across floors?' },
            { label: 'Sanctuary Town', query: 'What can I do in the Depth 0 Sanctuary Town?' },
            { label: 'Save & Export', query: 'How do SaveRYOD saves and .ryod.json blueprints work together?' }
        ]
    };
    let queueTipIndex = 0;
    let queueTipTimer = null;

    function getActiveQueueTips() {
        return REALM_QUEUE_TIPS[activeRealm] || REALM_QUEUE_TIPS.angband;
    }

    function startQueueTipRotation() {
        if (queueTipTimer) clearInterval(queueTipTimer);
        const tips = getActiveQueueTips();
        queueTipIndex = Math.floor(Math.random() * tips.length);
        if (queueLoreText) queueLoreText.textContent = tips[queueTipIndex];
        queueTipTimer = setInterval(() => {
            const curTips = getActiveQueueTips();
            queueTipIndex = (queueTipIndex + 1) % curTips.length;
            if (queueLoreText) {
                queueLoreText.style.opacity = '0';
                setTimeout(() => {
                    queueLoreText.textContent = curTips[queueTipIndex];
                    queueLoreText.style.opacity = '1';
                }, 300);
            }
        }, 7000);
    }

    function stopQueueTipRotation() {
        if (queueTipTimer) {
            clearInterval(queueTipTimer);
            queueTipTimer = null;
        }
    }

    // State Coordinator Methods
    function getAppState() {
        return appState;
    }

    function hideModals(exceptEl = null) {
        [splashOverlay, mainMenuOverlay, guideModal, loadModal, pauseModal, demoModal, realmModal, cmdPaletteModal, queueModal, pwaModal].forEach(m => {
            if (m && m !== exceptEl) m.classList.add('hidden');
        });
        const dm = document.getElementById('death-modal');
        if (dm && dm !== exceptEl) {
            if (hud && typeof hud.hideDeathModal === 'function') hud.hideDeathModal();
            else { dm.classList.add('hidden'); if (dm.open && typeof dm.close === 'function') { try { dm.close(); } catch (_) {} } }
        }
        if (exceptEl !== demoModal && window.demoPlayer && typeof window.demoPlayer.close === 'function') window.demoPlayer.close();
        if (exceptEl !== queueModal) stopQueueTipRotation();
        if (terminalContainer && exceptEl !== terminalContainer) terminalContainer.classList.add('hidden');
        const banner = document.getElementById('top-message-banner');
        if (banner) banner.style.display = 'none';
        const btnToggleChronicle = document.getElementById('btn-toggle-chronicle');
        if (btnToggleChronicle) btnToggleChronicle.style.display = 'none';
        const globalAudioBar = document.getElementById('global-audio-bar');
        if (globalAudioBar) {
            globalAudioBar.style.display = ((appState === 'game' && !exceptEl) || exceptEl === mainMenuOverlay) ? 'none' : 'flex';
        }
    }

    function renderMenuBackdropDiorama() {
        if (appState === 'game') return;
        if (!dungeon || typeof dungeon.updateDungeon !== 'function') {
            ensureEngine3DReady({ initGpu: true }).then((d) => {
                if (d && appState !== 'game') renderMenuBackdropDiorama();
            }).catch(() => {});
            return;
        }
        try {
            const w = 24, h = 24, px = 12, py = 12;
            const rows = [];
            for (let y = 0; y < h; y++) {
                let f = '', l = '', g = '', a = '';
                for (let x = 0; x < w; x++) {
                    const dx = x - px, dy = y - py;
                    const dist2 = dx * dx + dy * dy;
                    // Default: Verdant moonlit grass (feat 26 = 0x1a)
                    let featHex = '1a', glyph = '.', attrHex = '05';
                    if (x <= 1 || x >= w - 2 || y <= 1 || y >= h - 2) {
                        // Outer forest tree ring (feat 25 = 0x19)
                        featHex = '19'; glyph = '%'; attrHex = '05';
                    } else if (dist2 <= 25) {
                        // Inner sanctuary stone courtyard (feat 1 = 0x01) & cross cobblestone walkways (feat 27 = 0x1b)
                        if (Math.abs(dx) <= 1 || Math.abs(dy) <= 1) {
                            featHex = '1b'; glyph = '.'; attrHex = '0b';
                        } else {
                            featHex = '01'; glyph = '.'; attrHex = '01';
                        }
                    } else if (((x + y) % 5 === 0) && dist2 > 32 && dist2 < 72) {
                        // Scenic photogrammetry trees & foliage bushes framing the courtyard
                        if ((x * 3 + y) % 2 === 0) {
                            featHex = '19'; glyph = '%'; attrHex = '05';
                        } else {
                            featHex = '2a'; glyph = '"'; attrHex = '05';
                        }
                    }
                    // Iconic Sanctuary landmarks around the camera (px=12, py=12)
                    if (x === px && y === py - 4) {
                        // Consecrated High Altar with sacred flame to the North (feat 43 = 0x2b)
                        featHex = '2b'; glyph = '_'; attrHex = '0b';
                    } else if ((x === px - 3 || x === px + 3) && y === py - 3) {
                        // Twin Sparkling Magic Fountains (feat 44 = 0x2c)
                        featHex = '2c'; glyph = '_'; attrHex = '0e';
                    } else if ((x === px - 4 || x === px + 4) && (y === py - 1 || y === py + 3)) {
                        // Torchlit Stone Colonnade Pillars (feat 15 = 0x0f)
                        featHex = '0f'; glyph = '#'; attrHex = '02';
                    } else if ((x === px - 3 || x === px + 3) && y === py + 2) {
                        // Molten Lava Braziers (feat 23 = 0x17)
                        featHex = '17'; glyph = '~'; attrHex = '04';
                    } else if (x === px && y === py + 4) {
                        // Descending Stone Staircase (feat 6 = 0x06)
                        featHex = '06'; glyph = '>'; attrHex = '01';
                    }
                    f += featHex; l += '3'; g += glyph; a += attrHex;
                }
                rows.push({ y, f, l, g, a });
            }
            dungeon.lastPlayerHp = null;
            dungeon.updateDungeon({
                _isMenuDiorama: true,
                phase: 'play',
                realm: activeRealm || 'angband',
                // depth: 0 enables outdoors=true -> Celestial Sky Dome (Milky Way, Aurora, Crescent Moon & Twinkling Stars)
                player: { name: 'Adventurer', race: 'Human', class: 'Warrior', x: px, y: py, depth: 0, hp: 200, hp_max: 200, cur_light: 5, facing: 0 },
                map: { w, h, rows },
                // # ROOT-CAUSE: Omit floor item labels from menu sanctuary backdrop diorama so no text nameplates float behind menus.
                monsters: [],
                objects: []
            });
            if (dungeon.viewmodelGroup) dungeon.viewmodelGroup.visible = false;
            if (dungeon.rightHandGroup) dungeon.rightHandGroup.visible = false;
            if (dungeon.leftHandGroup) dungeon.leftHandGroup.visible = false;
            if (dungeon.terrainLabelsGroup) dungeon.terrainLabelsGroup.visible = false;
            dungeon.lastFrame = null;
        } catch (_) {}
    }

    function stopBackgroundSessionAndNarration() {
        if (window.chronicleManager) {
            if (typeof window.chronicleManager.stopStoryPlayback === 'function') {
                window.chronicleManager.stopStoryPlayback();
            }
            if (window.chronicleManager.audio && typeof window.chronicleManager.audio.stopSpeaking === 'function') {
                window.chronicleManager.audio.stopSpeaking();
            }
        }
        if (network && network.ws) {
            network.disconnect();
        }
    }

    function showSplash() {
        // # ROOT-CAUSE: Stop any background WebSocket session and Chronicle voice narration on Splash/Main Menu entry, and do not build the 576-tile 3D diorama 160ms into Splash load so the splash fire shader animates smoothly from frame 1.
        appState = 'splash';
        stopBackgroundSessionAndNarration();
        updateRealmUI();
        hideModals(splashOverlay);
        if (splashOverlay) splashOverlay.classList.remove('hidden');
        if (input) input.setTerminalMode(false);
        if (audio) {
            audio.playMenuNav();
            if (typeof audio.startMenuMusic === 'function') audio.startMenuMusic();
        }
        ensureMenuDioramaLoop();
    }

    function scheduleLocalPrewarm() {
        if (window.Dungeon3D && typeof window.Dungeon3D.prefetchRealmTextureHttp === 'function') {
            const warmTex = () => {
                if (appState === 'mainMenu' || appState === 'splash') {
                    window.Dungeon3D.prefetchRealmTextureHttp(activeRealm);
                }
            };
            if (typeof requestIdleCallback === 'function') {
                requestIdleCallback(warmTex, { timeout: 2000 });
            } else {
                setTimeout(warmTex, 700);
            }
        }
        if (window.LocalGameBridge && typeof window.LocalGameBridge.prewarm === 'function') {
            const runWarm = () => {
                if (appState === 'mainMenu' || appState === 'splash') {
                    window.LocalGameBridge.prewarm(activeRealm);
                }
            };
            if (typeof requestIdleCallback === 'function') {
                requestIdleCallback(runWarm, { timeout: 2000 });
            } else {
                setTimeout(runWarm, 600);
            }
        }
    }

    function showMainMenu() {
        appState = 'mainMenu';
        stopBackgroundSessionAndNarration();
        updateRealmUI();
        hideModals(mainMenuOverlay);
        const realmToastEl = document.getElementById('realm-toast-banner');
        if (realmToastEl) realmToastEl.classList.remove('show');
        if (mainMenuOverlay) {
            mainMenuOverlay.classList.remove('hidden');
            mainMenuOverlay.querySelectorAll('.realm-pill-btn img[loading="lazy"]').forEach((im) => { im.loading = 'eager'; });
        }
        if (input) input.setTerminalMode(false);
        if (audio) {
            audio.playMenuOpen();
            if (typeof audio.startMenuMusic === 'function') audio.startMenuMusic();
        }
        if (window.MenuRouter && typeof window.MenuRouter.clearPending === 'function') {
            window.MenuRouter.clearPending();
        }
        updateEngineModeUI();
        checkSaves();
        updateMenuSelectionUI();
        renderMenuBackdropDiorama();
        ensureMenuDioramaLoop();
        scheduleLocalPrewarm();
    }

    // Load Menu Handler
    async function showLoadMenu(fromPause = false) {
        loadPreviousState = fromPause ? 'pauseMenu' : 'mainMenu';
        appState = 'loadMenu';
        hideModals(loadModal);
        if (loadModal) loadModal.classList.remove('hidden');
        if (input) input.setTerminalMode(false);
        if (audio) audio.playMenuOpen();
        selectedSaveIndex = 0;
        await fetchAndRenderSaves();
    }

    function hideLoadMenu() {
        if (loadModal) loadModal.classList.add('hidden');
        if (audio) audio.playMenuNav();
        if (loadPreviousState === 'pauseMenu') {
            showPauseMenu();
        } else {
            showMainMenu();
        }
    }

    function collectClientOwnerTokensHeader() {
        try {
            const tokens = [];
            for (let i = 0; i < localStorage.length && tokens.length < 32; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith('angband3d_owner_')) {
                    const v = (localStorage.getItem(k) || '').trim();
                    if (v && /^[a-zA-Z0-9_.-]+$/.test(v) && !tokens.includes(v)) {
                        tokens.push(v);
                    }
                }
            }
            return tokens.join(',');
        } catch (_) {
            return '';
        }
    }

    async function fetchRealmSavesList(realmParam) {
        const tokHdr = collectClientOwnerTokensHeader();
        const extra = tokHdr ? { 'X-Owner-Token': tokHdr } : {};
        const headers = (window.SaveVaultClient && typeof window.SaveVaultClient.buildAuthHeaders === 'function')
            ? window.SaveVaultClient.buildAuthHeaders(realmParam, null, extra)
            : extra;
        return fetch(`/api/saves?realm=${encodeURIComponent(realmParam)}`, { headers });
    }

    async function fetchAndRenderSaves() {
        if (!loadSaveList) return;
        loadSaveList.innerHTML = `
            <div class="save-loading-state">
                <div class="spinner"></div>
                <span>Scanning ${engineMode === 'local' ? 'Dual-Vault (Device + Cloud)' : 'realm archives'}...</span>
            </div>
        `;
        try {
            const realmParam = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband');
            if (window.SaveVaultClient && typeof window.SaveVaultClient.listUnifiedSaves === 'function') {
                loadedSaves = await window.SaveVaultClient.listUnifiedSaves(realmParam, window.LocalSaveManager);
            } else if (engineMode === 'local' && window.LocalSaveManager) {
                loadedSaves = await LocalSaveManager.listSaves();
            } else {
                const res = await fetchRealmSavesList(realmParam);
                if (res.ok) {
                    const data = await res.json();
                    loadedSaves = data.saves || [];
                } else {
                    loadedSaves = [];
                }
            }
        } catch (err) {
            console.warn('[LoadMenu] Error fetching saves:', err);
            loadedSaves = [];
        }
        renderSaveListUI();
    }

    function renderSaveListUI() {
        if (!loadSaveList) return;
        loadSaveList.innerHTML = '';
        if (loadedSaves.length === 0) {
            loadSaveList.innerHTML = `
                <div class="save-empty-state">
                    <div class="save-empty-icon">📜</div>
                    <div class="save-empty-title">No Saved Games Found</div>
                    <div class="save-empty-desc">You do not have any saved adventurers yet. Begin a new quest from the Main Menu!</div>
                    <button id="btn-empty-start-scratch" class="btn-gold" style="margin-top: 10px;">⚔ Start from Scratch</button>
                </div>
            `;
            const btnScratch = document.getElementById('btn-empty-start-scratch');
            if (btnScratch) {
                btnScratch.addEventListener('click', () => {
                    hideLoadMenu();
                    startNewRandomHero();
                });
            }
            return;
        }
        if (selectedSaveIndex >= loadedSaves.length) {
            selectedSaveIndex = Math.max(0, loadedSaves.length - 1);
        }
        loadedSaves.forEach((save, idx) => {
            const card = document.createElement('div');
            card.className = `save-item-card ${idx === selectedSaveIndex ? 'selected' : ''}`;
            card.dataset.index = idx;
            const activeR = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband');
            const realmBadge = save.realmTag || (save.realm || activeR).toUpperCase().slice(0, 4);
            const modDate = formatSaveTimestamp(save, true) || 'Unknown';
            const sizeKb = save.sizeBytes ? `${Math.round(save.sizeBytes / 1024)} KB` : '';
            card.innerHTML = `
                <div class="save-item-left">
                    <span class="save-bullet">►</span>
                    <div class="save-item-details">
                        <div class="save-item-name"><span class="save-realm-tag">[${escapeHtml(realmBadge)}]</span> ${escapeHtml(formatDisplayHeroName(save.characterName || save.filename))}</div>
                        <div class="save-item-summary">${escapeHtml(save.description || 'Saved Adventurer')}</div>
                        <div class="save-item-meta">🕒 ${escapeHtml(modDate)}${sizeKb ? ' • ' + escapeHtml(sizeKb) : ''}</div>
                    </div>
                </div>
                <div class="save-item-actions">
                    <button class="btn-save-load btn-gold">Load [Enter]</button>
                    <button class="btn-save-download btn-gold-outline" title="Download local copy of save (.sav)">📥 Download</button>
                    ${(activeR === 'ryod' || save.realm === 'ryod' || String(realmBadge).startsWith('RYOD')) ? '<button class="btn-save-blueprint btn-gold-outline" title="Export embedded RYOD World Blueprint (.ryod.json)">🎲 Blueprint</button>' : ''}
                    <button class="btn-save-delete btn-danger-outline" title="Delete save file">🗑 Delete</button>
                </div>
            `;
            card.addEventListener('click', (e) => {
                if (e.target.closest('.btn-save-delete') || e.target.closest('.btn-save-download') || e.target.closest('.btn-save-blueprint')) return;
                selectedSaveIndex = idx;
                updateSaveSelectionUI();
                loadSelectedSave(save);
            });
            card.addEventListener('mouseenter', () => {
                selectedSaveIndex = idx;
                updateSaveSelectionUI();
            });
            const btnLoad = card.querySelector('.btn-save-load');
            if (btnLoad) {
                btnLoad.addEventListener('click', (e) => {
                    e.stopPropagation();
                    loadSelectedSave(save);
                });
            }
            const btnDownload = card.querySelector('.btn-save-download');
            if (btnDownload) {
                btnDownload.addEventListener('click', (e) => {
                    e.stopPropagation();
                    downloadSave(save);
                });
            }
            const btnBlueprint = card.querySelector('.btn-save-blueprint');
            if (btnBlueprint) {
                btnBlueprint.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const bpUrl = `/api/saves/${encodeURIComponent(save.filename)}/blueprint?realm=ryod`;
                    const bpName = `${(save.characterName || save.filename || 'ryod_world').replace(/[^a-zA-Z0-9_-]/g, '_')}.ryod.json`;
                    triggerFileDownload(bpUrl, bpName);
                });
            }
            const btnDelete = card.querySelector('.btn-save-delete');
            if (btnDelete) {
                btnDelete.addEventListener('click', (e) => {
                    e.stopPropagation();
                    deleteSelectedSave(save);
                });
            }
            loadSaveList.appendChild(card);
        });
        renderMainMenuSavesPanel();
    }

    function renderMainMenuSavesPanel() {
        const listEl = document.getElementById('main-menu-saves-list');
        if (!listEl) return;
        listEl.innerHTML = '';
        if (!loadedSaves || loadedSaves.length === 0) {
            listEl.innerHTML = '<div style="color:#94a3b8; font-size:11.5px; padding:6px 0;">No saved adventurers in this realm archive.</div>';
            return;
        }
        const activeR = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband');
        loadedSaves.forEach((save) => {
            const item = document.createElement('div');
            item.className = 'main-menu-save-item';
            const realmBadge = save.realmTag || (save.realm || activeR).toUpperCase().slice(0, 4);
            const stamp = formatSaveTimestamp(save, false);
            item.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:rgba(14,20,32,0.6); border:1px solid rgba(212,175,55,0.2); border-radius:6px; cursor:pointer; font-size:12px; margin-bottom:4px; transition:all 0.15s ease; gap:8px;';
            item.innerHTML = `
                <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:0;">
                    <span style="color:#38bdf8; font-weight:700; font-size:10.5px; margin-right:4px;">[${escapeHtml(realmBadge)}]</span>
                    <strong style="color:#ffd700;">${escapeHtml(formatDisplayHeroName(save.characterName || save.filename))}</strong>
                    <span style="color:#94a3b8; font-size:10.5px; margin-left:6px;">${escapeHtml(stamp)}</span>
                    <span style="color:#8892b0; font-size:11px; margin-left:6px;">${escapeHtml(save.description || '')}</span>
                </div>
                <button type="button" class="btn-panel-action" style="color:#38bdf8; flex-shrink:0;">Load ➔</button>
            `;
            item.addEventListener('mouseenter', () => {
                item.style.borderColor = '#ffd700';
                item.style.background = 'rgba(28,38,60,0.8)';
            });
            item.addEventListener('mouseleave', () => {
                item.style.borderColor = 'rgba(212,175,55,0.2)';
                item.style.background = 'rgba(14,20,32,0.6)';
            });
            item.addEventListener('click', () => {
                loadSelectedSave(save);
            });
            listEl.appendChild(item);
        });
    }

    function updateSaveSelectionUI() {
        const cards = loadSaveList ? loadSaveList.querySelectorAll('.save-item-card') : [];
        cards.forEach((card, i) => {
            if (i === selectedSaveIndex) {
                card.classList.add('selected');
                card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            } else {
                card.classList.remove('selected');
            }
        });
    }

    function navigateLoadList(delta = 1) {
        if (loadedSaves.length === 0) return;
        selectedSaveIndex = (selectedSaveIndex + delta + loadedSaves.length) % loadedSaves.length;
        if (audio) audio.playMenuNav();
        updateSaveSelectionUI();
    }

    function loadSelectedSave(save = null) {
        const target = save || (loadedSaves.length > 0 ? loadedSaves[selectedSaveIndex] : null);
        if (!target) return;
        if (audio) audio.playMenuSelect();
        if (loadModal) loadModal.classList.add('hidden');
        startGame({
            charName: target.characterName || 'Adventurer',
            saveFile: target.filename,
            isNew: false,
            autoBirth: false
        });
    }

    async function triggerFileDownload(url, defaultFilename) {
        try {
            const tokHdr = collectClientOwnerTokensHeader();
            const resp = await fetch(url, {
                headers: tokHdr ? { 'X-Owner-Token': tokHdr } : {}
            });
            if (!resp.ok) {
                throw new Error(`Server returned HTTP ${resp.status}`);
            }
            const blob = await resp.blob();
            const blobUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = defaultFilename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
            return true;
        } catch (err) {
            console.warn('[triggerFileDownload failed, fallback to direct anchor click]', err);
            const a = document.createElement('a');
            a.href = url;
            a.download = defaultFilename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            return true;
        }
    }

    function buildClientSaveExportFilename(target, fallbackRealm) {
        if (target && target.downloadFilename) return target.downloadFilename;
        const realmTag = ((target && (target.realmTag || target.realm)) || fallbackRealm || 'ANGB').toUpperCase().slice(0, 4);
        const d = (target && target.lastModified) ? new Date(target.lastModified) : new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}`;
        const rawBase = ((target && (target.characterName || target.filename)) || 'Adventurer').replace(/\.sav$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_');
        return `${rawBase}_${realmTag}_${stamp}.sav`;
    }

    async function downloadSave(save = null) {
        const target = save || (loadedSaves.length > 0 ? loadedSaves[selectedSaveIndex] : null);
        if (!target || !target.filename) return;
        if (audio) audio.playMenuSelect();
        const realmParam = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband');
        const outName = buildClientSaveExportFilename(target, realmParam);
        if (engineMode === 'local' && window.LocalSaveManager) {
            const bytes = await LocalSaveManager.getSaveData(target.filename);
            if (bytes) {
                const blob = new Blob([bytes], { type: 'application/octet-stream' });
                const blobUrl = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = outName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
                return;
            }
        }
        const url = `/api/saves/${encodeURIComponent(target.filename)}?realm=${encodeURIComponent(realmParam)}`;
        await triggerFileDownload(url, outName);
    }

    function downloadSelectedSave() {
        downloadSave();
    }

    async function uploadSave(file) {
        if (!file) return;
        const statusEl = document.getElementById('save-upload-status');
        if (statusEl) statusEl.textContent = 'Validating file...';
        try {
            if (file.name && file.name.toLowerCase().endsWith('.json')) {
                const rawJson = await file.text();
                const parsed = JSON.parse(rawJson);
                const bp = parsed.ryodBlueprint || parsed.blueprint || parsed;
                if (window.RyodForge && typeof window.RyodForge.applyBlueprintToRuntime === 'function') {
                    const compiled = window.RyodForge.applyBlueprintToRuntime(bp);
                    if (typeof window.RyodForge.saveBlueprintToLibrary === 'function') {
                        window.RyodForge.saveBlueprintToLibrary(compiled);
                    }
                    if (appState !== 'game') selectRealm('ryod', false);
                    if (statusEl) {
                        statusEl.textContent = `✓ Imported RYOD Blueprint '${compiled.title || 'Custom World'}' [${compiled.ryodHash}]!`;
                        setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 4500);
                    }
                    showRealmToast(`🎲 Imported RYOD Blueprint: ${compiled.title || 'Custom World'} [RYOD:${String(compiled.ryodHash || '').slice(0, 4)}]`);
                    if (typeof window.RyodForge.open === 'function') window.RyodForge.open();
                    return;
                }
            }
            const buf = await file.arrayBuffer();
            if (buf.byteLength < 36) {
                alert('Selected file is too small to be a valid Yendor Engine save file.');
                if (statusEl) statusEl.textContent = '';
                return;
            }
            const header = new TextDecoder('ascii').decode(new Uint8Array(buf.slice(0, 8)));
            const validHeaders = new Set(['SaveVNLA', 'SaveSILQ', 'SaveFROX', 'SaveHENG', 'SaveNHCK', 'SaveDCSS', 'SaveBROG', 'SaveROGU', 'SaveRYOD']);
            if (!validHeaders.has(header)) {
                alert('Invalid savefile: Unrecognized realm magic header.');
                if (statusEl) statusEl.textContent = '';
                return;
            }
            if (header === 'SaveRYOD' && activeRealm !== 'ryod' && appState !== 'game') {
                selectRealm('ryod', false);
            }
            const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
            if (engineMode === 'local' && window.LocalSaveManager) {
                if (statusEl) statusEl.textContent = 'Saving to device storage...';
                await LocalSaveManager.putSaveData(cleanName, new Uint8Array(buf));
                if (statusEl) {
                    statusEl.textContent = `✓ Saved '${cleanName}' to device!`;
                    setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 4000);
                }
                if (audio) audio.playMenuSelect();
                await fetchAndRenderSaves();
                checkSaves();
                return;
            }
            if (statusEl) statusEl.textContent = 'Uploading to realm...';
            const realmParam = header === 'SaveRYOD' ? 'ryod' : ((window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband'));
            const ownerToken = localStorage.getItem(`angband3d_owner_${cleanName}`) || '';
            const res = await fetch(`/api/saves/upload?realm=${encodeURIComponent(realmParam)}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'X-Character-Name': cleanName,
                    'X-Owner-Token': ownerToken
                },
                body: buf
            });
            if (!res.ok) {
                const errJson = await res.json().catch(() => ({}));
                alert(`Upload failed: ${errJson.error || res.statusText}`);
                if (statusEl) statusEl.textContent = '';
                return;
            }
            const data = await res.json();
            if (statusEl) {
                statusEl.textContent = `✓ Uploaded '${data.metadata?.characterName || cleanName}'!`;
                setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 4000);
            }
            if (audio) audio.playMenuSelect();
            await fetchAndRenderSaves();
            checkSaves();
        } catch (err) {
            console.error('[Upload Error]', err);
            alert(`Error uploading save: ${err.message}`);
            if (statusEl) statusEl.textContent = '';
        }
    }

    function triggerSaveUpload() {
        const fileInput = document.getElementById('file-save-upload');
        if (fileInput) fileInput.click();
    }

    async function downloadCurrentSave() {
        if (audio) audio.playMenuSelect();
        try {
            network.sendCommand('save');
            network.sendKey('C-s');
        } catch (_) {}
        const banner = document.getElementById('message-text');
        if (banner) {
            banner.textContent = 'Saving progress and preparing export...';
        }
        // Allow engine time to flush authoritative savefile to disk
        await new Promise(r => setTimeout(r, 600));
        try {
            const currentChar = (lastFrame && lastFrame.player && lastFrame.player.name)
                ? lastFrame.player.name.trim()
                : (network.currentChar || 'Adventurer');
            const realmParam = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband');
            const res = await fetchRealmSavesList(realmParam);
            let matchedSave = null;
            if (res.ok) {
                const data = await res.json();
                const saves = data.saves || [];
                matchedSave = saves.find(s =>
                    (s.characterName && s.characterName.toLowerCase() === currentChar.toLowerCase()) ||
                    (s.filename && s.filename.toLowerCase() === currentChar.toLowerCase()) ||
                    (s.filename && s.filename.toLowerCase().startsWith(currentChar.toLowerCase()))
                );
                if (!matchedSave && saves.length > 0) {
                    matchedSave = saves[0];
                }
            }
            const outName = buildClientSaveExportFilename(matchedSave || { characterName: currentChar }, realmParam);
            if (matchedSave) {
                await downloadSave(matchedSave);
                if (banner) banner.textContent = `Exported '${matchedSave.downloadFilename || outName}' successfully!`;
            } else {
                // Direct fallback: Download directly from /api/saves/latest
                const fallbackUrl = `/api/saves/latest?char=${encodeURIComponent(currentChar)}&realm=${encodeURIComponent(realmParam)}`;
                await triggerFileDownload(fallbackUrl, outName);
                if (banner) banner.textContent = `Exported '${outName}' successfully!`;
            }
        } catch (err) {
            console.error('[DownloadCurrentSave Error]', err);
            // Fallback direct download
            const currentChar = (lastFrame && lastFrame.player && lastFrame.player.name)
                ? lastFrame.player.name.trim()
                : (network.currentChar || 'Adventurer');
            const fallbackUrl = `/api/saves/latest?char=${encodeURIComponent(currentChar)}`;
            const outName = `${currentChar.replace(/[^a-zA-Z0-9_-]/g, '_')}.sav`;
            await triggerFileDownload(fallbackUrl, outName);
        }
        resumeGame();
    }

    async function deleteSelectedSave(save = null) {
        const target = save || (loadedSaves.length > 0 ? loadedSaves[selectedSaveIndex] : null);
        if (!target) return;
        const confirmName = target.characterName || target.filename;
        const locationText = engineMode === 'local' ? 'from device storage' : 'permanently from the server';
        if (!window.confirm(`Are you sure you want to delete '${confirmName}' ${locationText}?`)) {
            return;
        }
        if (engineMode === 'local' && window.LocalSaveManager) {
            await LocalSaveManager.deleteSave(target.filename);
            if (audio) audio.playMenuNav();
            await fetchAndRenderSaves();
            checkSaves();
            return;
        }
        try {
            const realmParam = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband');
            const ownerToken = localStorage.getItem(`angband3d_owner_${target.filename}`) || '';
            const res = await fetch(`/api/saves/${encodeURIComponent(target.filename)}?realm=${encodeURIComponent(realmParam)}`, { 
                method: 'DELETE',
                headers: {
                    'X-Owner-Token': ownerToken
                }
            });
            if (res.ok) {
                if (audio) audio.playMenuNav();
                // Also clean up local token
                localStorage.removeItem(`angband3d_owner_${target.filename}`);
                await fetchAndRenderSaves();
                checkSaves();
            } else {
                alert(`Failed to delete save: ${res.statusText}`);
            }
        } catch (err) {
            alert(`Error deleting save: ${err.message}`);
        }
    }

    // In-Game Pause Menu Handlers
    function showPauseMenu() {
        appState = 'pauseMenu';
        hideModals(pauseModal);
        if (pauseModal) pauseModal.classList.remove('hidden');
        if (input) input.setTerminalMode(false);
        if (pauseCharDisplay && lastFrame && lastFrame.player) {
            const p = lastFrame.player;
            const trHeng = (val) => {
                if (!val || activeRealm !== 'hengband' || langMode === 'jp') return val || '';
                if (window.HengTranslate && typeof window.HengTranslate.translateName === 'function') {
                    return window.HengTranslate.translateName(val, 1, langMode) || val;
                }
                const m = window.__JP_TERM_TRANSLATIONS;
                return (m && m[val]) || val;
            };
            const charDesc = p.name ? `${p.name} (${trHeng(p.race)} ${trHeng(p.class)})` : 'Hero of Angband';
            pauseCharDisplay.textContent = `Current Character: ${charDesc}`;
        }
        selectedPauseIndex = 0;
        updatePauseMenuSelectionUI();
        const pauseDpadBtn = document.getElementById('btn-toggle-dpad');
        if (pauseDpadBtn) {
            const dpadVis = isDpadActiveNow();
            pauseDpadBtn.classList.toggle('active', dpadVis);
            pauseDpadBtn.classList.toggle('panel-off', !dpadVis);
            pauseDpadBtn.setAttribute('aria-pressed', dpadVis ? 'true' : 'false');
        }
        if (typeof syncHudScaleControl === 'function') syncHudScaleControl();
        if (audio) audio.playMenuOpen();
    }

    function hidePauseMenu() {
        if (pauseModal) pauseModal.classList.add('hidden');
        if (audio) audio.playMenuNav();
    }

    function resumeGame() {
        hidePauseMenu();
        appState = 'game';
        updateViewMode();
    }

    async function saveGameNow() {
        if (network && typeof network.saveGame === 'function') {
            await network.saveGame();
        } else if (network) {
            network.sendCommand('save');
            network.sendKey('C-s');
        }
        if (audio) audio.playMenuSelect();
        const banner = document.getElementById('message-text');
        if (banner) {
            banner.textContent = 'Game Saved Successfully.';
        }
        resumeGame();
    }

    function updatePauseMenuSelectionUI() {
        pauseOptionBtns.forEach((btn, i) => {
            if (i === selectedPauseIndex) {
                btn.classList.add('selected');
            } else {
                btn.classList.remove('selected');
            }
        });
    }

    function navigatePauseMenu(delta = 1) {
        selectedPauseIndex = (selectedPauseIndex + delta + pauseOptionBtns.length) % pauseOptionBtns.length;
        if (audio) audio.playMenuNav();
        updatePauseMenuSelectionUI();
    }

    function selectPauseMenuItem(index) {
        if (index >= 0 && index < pauseOptionBtns.length) {
            selectedPauseIndex = index;
            updatePauseMenuSelectionUI();
        }
    }

    const pauseActions = [
        resumeGame, saveGameNow, downloadCurrentSave, () => showLoadMenu(true),
        startNewRandomHero, startNewCustomHero, () => showGuide(1, 'pauseMenu'),
        () => input && input.toggleFullscreen(), returnToMainMenu
    ];
    function activatePauseMenuItem() {
        if (audio) audio.playMenuSelect();
        const action = pauseActions[selectedPauseIndex];
        if (action) action();
    }

    // =========================================================================
    // 9-Realm Dynamic Adventurer's Codex & Novice Roguelike Guide
    // =========================================================================
    let guideActiveRealm = activeRealm || 'angband';

    function renderRealmSurvivalGuide(realmKey) {
        const key = (realmKey && REALM_DATA[realmKey]) ? realmKey : (activeRealm && REALM_DATA[activeRealm] ? activeRealm : 'angband');
        guideActiveRealm = key;
        if (window.AdventurerGuide && typeof window.AdventurerGuide.render === 'function') {
            window.AdventurerGuide.render(key, {
                REALM_DATA,
                getGuideRealm: () => guideActiveRealm,
                setGuideRealm: (rk) => { guideActiveRealm = rk; },
                switchTab: (idx) => switchGuideTab(idx),
                playNav: () => { if (audio) audio.playMenuNav(); },
                openCommandPalette: () => {
                    hideGuide();
                    if (window.CommandPalette && typeof window.CommandPalette.open === 'function') {
                        window.CommandPalette.open();
                    }
                },
                openTerminalHelp: () => {
                    hideGuide();
                    if (appState === 'game' && network) {
                        if (input && !input.terminalMode) toggleTerminalView();
                        network.sendKey('?');
                    }
                },
                quickPlayRealm: async (targetRealm) => {
                    const rk = targetRealm || guideActiveRealm || 'angband';
                    if (guideModal) guideModal.classList.add('hidden');
                    if (audio) audio.playMenuSelect();
                    if (guidePreviousState === 'game' || guidePreviousState === 'pauseMenu') {
                        await returnToMainMenu();
                    }
                    selectRealm(rk, false);
                    startNewRandomHero();
                },
                openRyodForge: async () => {
                    if (guideModal) guideModal.classList.add('hidden');
                    if (audio) audio.playMenuSelect();
                    if (guidePreviousState === 'game' || guidePreviousState === 'pauseMenu') {
                        await returnToMainMenu();
                    }
                    if (activeRealm !== 'ryod') selectRealm('ryod', false);
                    await ensureRyodForgeReady();
                    if (window.RyodForge && typeof window.RyodForge.open === 'function') {
                        window.RyodForge.open();
                    } else {
                        showMainMenu();
                    }
                }
            });
        } else {
            ensureGuideReady().then((ag) => {
                if (ag && appState === 'guide') renderRealmSurvivalGuide(key);
            });
        }
    }

    // Guide Modal Handlers
    function showGuide(tabIndex = 0, fromState = null) {
        guidePreviousState = fromState || appState;
        appState = 'guide';
        hideModals(guideModal);
        if (guideModal) guideModal.classList.remove('hidden');
        if (input) input.setTerminalMode(false);
        renderRealmSurvivalGuide(activeRealm || 'angband');
        switchGuideTab(tabIndex);
        if (audio) audio.playMenuOpen();
    }

    function hideGuide() {
        if (guideModal) guideModal.classList.add('hidden');
        if (audio) audio.playMenuNav();
        if (guidePreviousState === 'splash') {
            showSplash();
        } else if (guidePreviousState === 'pauseMenu') {
            showPauseMenu();
        } else if (guidePreviousState === 'game') {
            appState = 'game';
        } else {
            showMainMenu();
        }
    }

    function switchGuideTab(tabIndex) {
        const idx = Math.max(0, Math.min(guideTabs.length - 1, tabIndex));
        const searchInp = document.getElementById('guide-global-search');
        const searchResults = document.getElementById('guide-search-results');
        if (searchInp && searchInp.value) searchInp.value = '';
        if (searchResults) { searchResults.classList.add('hidden'); searchResults.innerHTML = ''; }
        guideTabs.forEach((tab, i) => {
            const on = (i === idx);
            tab.classList.toggle('active', on);
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
            if (typeof tab.toggleAttribute === 'function') tab.toggleAttribute('focusgroupstart', on);
            if (on && typeof tab.scrollIntoView === 'function') {
                try { tab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' }); } catch (_) { tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
            }
        });
        if (window.YasdPrimitives && typeof window.YasdPrimitives.activateCachedTab === 'function') {
            window.YasdPrimitives.activateCachedTab(guideContents, idx, { untilFound: true });
        } else {
            guideContents.forEach((content, i) => {
                const on = (i === idx);
                content.classList.toggle('active', on);
                if (on) { content.removeAttribute('hidden'); content.setAttribute('tabindex', '0'); }
                else { content.setAttribute('hidden', 'until-found'); content.removeAttribute('tabindex'); }
            });
        }
        const body = document.getElementById('guide-body');
        if (body) body.scrollTop = 0;
    }

    function cycleGuideTab(delta = 1) {
        let activeIdx = 0;
        guideTabs.forEach((tab, i) => {
            if (tab.classList.contains('active')) activeIdx = i;
        });
        const newIdx = (activeIdx + delta + guideTabs.length) % guideTabs.length;
        if (audio) audio.playMenuNav();
        switchGuideTab(newIdx);
    }

    function updateMenuSelectionUI() {
        menuOptionBtns.forEach((btn, i) => {
            if (i === selectedMenuIndex) {
                btn.classList.add('selected');
            } else {
                btn.classList.remove('selected');
            }
        });
    }

    function navigateMenu(delta = 1) {
        selectedMenuIndex = (selectedMenuIndex + delta + menuOptionBtns.length) % menuOptionBtns.length;
        if (audio) audio.playMenuNav();
        updateMenuSelectionUI();
    }

    function selectMenuItem(index) {
        const domIdx = Array.from(menuOptionBtns).findIndex((b) => Number(b.dataset.index) === index);
        const resolved = domIdx >= 0 ? domIdx : index;
        if (resolved >= 0 && resolved < menuOptionBtns.length) {
            selectedMenuIndex = resolved;
            updateMenuSelectionUI();
        }
    }

    let checkSavesReqSeq = 0;
    async function checkSaves() {
        const reqSeq = ++checkSavesReqSeq;
        const realmParam = String((window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband')).toLowerCase();
        const btnContinue = document.getElementById('btn-menu-continue');
        const btnRandom = document.getElementById('btn-menu-random');
        try {
            let saves = [];
            if (window.SaveVaultClient && typeof window.SaveVaultClient.listUnifiedSaves === 'function') {
                saves = await window.SaveVaultClient.listUnifiedSaves(realmParam, window.LocalSaveManager);
            } else if (engineMode === 'local' && window.LocalSaveManager) {
                saves = await LocalSaveManager.listSaves();
            } else {
                const res = await fetchRealmSavesList(realmParam);
                if (res.ok) {
                    const data = await res.json();
                    saves = data.saves || [];
                }
            }
            const nowRealm = String((window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband')).toLowerCase();
            if (reqSeq !== checkSavesReqSeq || nowRealm !== realmParam) return;
            saves = Array.isArray(saves) ? saves.filter((s) => !s.realm || String(s.realm).toLowerCase() === realmParam) : [];
            if (saves.length > 0) {
                latestSave = saves[0];
                loadedSaves = saves;
                if (window.RealmCarousel && typeof window.RealmCarousel.setResumeCandidate === 'function') {
                    window.RealmCarousel.setResumeCandidate(Object.assign({}, latestSave, { realm: latestSave.realm || realmParam }));
                }
                const activeR = realmParam;
                const realmBadge = latestSave.realmTag || (latestSave.realm || activeR).toUpperCase().slice(0, 4);
                const stampStr = formatSaveTimestamp(latestSave, false);
                const label = document.getElementById('menu-continue-label');
                const desc = document.getElementById('menu-continue-desc');
                if (label) label.textContent = `Continue ([${realmBadge}] ${formatDisplayHeroName(latestSave.characterName || latestSave.filename)})`;
                if (desc) desc.textContent = `${latestSave.description || 'Saved Adventurer'}${stampStr ? ' • ' + stampStr : ''}`;
                if (btnContinue) {
                    btnContinue.classList.add('btn-primary-cta', 'has-save');
                    btnContinue.style.opacity = '1.0';
                }
                if (btnRandom) btnRandom.classList.remove('btn-primary-cta');
                selectedMenuIndex = 0;
                updateMenuSelectionUI();
                renderMainMenuSavesPanel();
                return;
            }
        } catch (_) {}
        const nowRealmErr = String((window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : (activeRealm || 'angband')).toLowerCase();
        if (reqSeq !== checkSavesReqSeq || nowRealmErr !== realmParam) return;
        latestSave = null;
        loadedSaves = [];
        if (window.RealmCarousel && typeof window.RealmCarousel.setResumeCandidate === 'function') {
            window.RealmCarousel.setResumeCandidate(null);
        }
        const shortRealm = (REALM_DATA[realmParam]?.name || realmParam).split(' ')[0];
        const label = document.getElementById('menu-continue-label');
        if (label) {
            if (realmParam === 'hengband' && langMode === 'jp') label.textContent = 'Hengband の冒険データなし';
            else if (realmParam === 'hengband' && langMode === 'bilingual') label.textContent = `No Saved Hero in ${shortRealm} (記録なし)`;
            else label.textContent = `No Saved Hero in ${shortRealm}`;
        }
        const desc = document.getElementById('menu-continue-desc');
        if (desc) desc.textContent = 'Choose [2] Quick Start or [3] Custom Hero below to start a new run';
        if (btnContinue) {
            btnContinue.classList.remove('btn-primary-cta', 'has-save');
            btnContinue.style.opacity = '0.75';
        }
        if (btnRandom) btnRandom.classList.add('btn-primary-cta');
        selectedMenuIndex = 1;
        updateMenuSelectionUI();
        renderMainMenuSavesPanel();
    }

    function activateMenuItem(overrideIndex = null) {
        if (audio) audio.playMenuSelect();
        const selBtn = menuOptionBtns[selectedMenuIndex];
        const defaultIdx = (selBtn && selBtn.dataset.index !== undefined) ? Number(selBtn.dataset.index) : selectedMenuIndex;
        const idx = overrideIndex !== null ? overrideIndex : defaultIdx;
        const menuActions = [
            () => latestSave ? startGame({ charName: latestSave.characterName || 'Adventurer', saveFile: latestSave.filename, isNew: false, autoBirth: false }) : startNewRandomHero(),
            startNewRandomHero, startNewCustomHero, () => showLoadMenu(false),
            () => showGuide(0, 'mainMenu'), () => showPWAModal('mainMenu'),
            () => showGuide(7, 'mainMenu'), () => showGuide(7, 'mainMenu'), () => showSplash()
        ];
        if (menuActions[idx]) menuActions[idx]();
    }

    const REALM_HERO_NAMES = {
        hengband: {
            japanese: ['Musashi', 'Kojiro', 'Nobunaga', 'Masamune', 'Yukimura', 'Hanzo', 'Goemon', 'Raiko', 'Kenshin', 'Shingen', 'Benkei', 'Yoshitsune', 'Tomoe', 'Kotaro', 'Jubei', 'Saizo', 'Sasuke', 'Genji', 'Kiyomori', 'Hideyoshi'],
            amberite: ['Corwin', 'Benedict', 'Eric', 'Random', 'Bleys', 'Brand', 'Gerard', 'Julian', 'Caine', 'Dworkin', 'Merlin', 'Martin', 'Jurt', 'Fiona', 'Llewella']
        },
        silq: ['Beren', 'Fingolfin', 'Feanor', 'Turin', 'Tuor', 'Earendil', 'Hurin', 'Beleg', 'Mablung', 'Finrod', 'Glorfindel', 'Ecthelion', 'Voronwe', 'Daeron', 'Luthien', 'Idril', 'Morwen', 'Celegorm', 'Curufin', 'Maglor'],
        frogcomposband: ['Elric', 'Conan', 'Fafhrd', 'GrayMouser', 'Belgarath', 'Sparrowhawk', 'Corwin', 'Arthur', 'Roland', 'Gwydion', 'Vlad', 'Geralt', 'Locke', 'Kvothe', 'Cugel'],
        nethack: ['Rodney', 'Maud', 'Izchak', 'Croesus', 'Pelias', 'Orion', 'Shaman', 'Neferet', 'Thoth', 'Brigit', 'Crom', 'Lugh', 'Tyr', 'Hermes', 'Athena'],
        dcss: ['Zot', 'Xom', 'Okawaru', 'Trog', 'SifMuna', 'Vehumet', 'Makhleb', 'Ashenzari', 'Nemelex', 'Cheibriados', 'Qazlal', 'Uskayaw'],
        brogue: ['Anya', 'Kael', 'Orin', 'Rowan', 'Sylas', 'Tarin', 'Vael', 'Wren', 'Bram', 'Cora'],
        rogue: ['Rodney', 'Kord', 'Morden', 'Gygax', 'Arneson', 'Tenser', 'Bigby', 'Melf', 'Otiluke', 'Drawmij'],
        angband: ['Aragorn', 'Boromir', 'Faramir', 'Theoden', 'Eomer', 'Bard', 'Beren', 'Isildur', 'Elendil', 'Thorin', 'Gimli', 'Gloin', 'Dain', 'Frodo', 'Samwise'],
        ryod: ['Aethelgard', 'Vaelen', 'Kaelith', 'Thalor', 'Seraphina', 'Ignis', 'Nyx', 'Draven', 'Aurelius', 'Zephyr']
    };

    const CLIENT_REALM_TAGS = {
        angband: 'ANGB', silq: 'SILQ', frogcomposband: 'FROG', hengband: 'HENG',
        nethack: 'NHCK', dcss: 'DCSS', brogue: 'BROG', rogue: 'ROGU', ryod: 'RYOD'
    };

    function formatDisplayHeroName(raw) {
        if (!raw || typeof raw !== 'string') return raw || '';
        const cleaned = raw.trim()
            .replace(/_(?:ANGB|SILQ|FROG|HENG|NHCK|DCSS|BROG|ROGU|RYOD)_\d{4}_\d{4}(?:_\d+)?$/i, '')
            .replace(/_[A-Z]{3,5}_\d{4}_\d{4}(?:_\d+)?$/, '');
        return cleaned || raw.trim();
    }
    if (typeof window !== 'undefined') window.formatDisplayHeroName = formatDisplayHeroName;

    function formatSaveTimestamp(save, includeSeconds = false) {
        if (!save || typeof save !== 'object') return '';
        let raw = (save.timestamp !== undefined && save.timestamp !== null && save.timestamp !== '') ? save.timestamp : save.lastModified;
        if (raw === undefined || raw === null || raw === '') return '';
        let ms = null;
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            ms = raw < 1e12 ? raw * 1000 : raw;
        } else {
            const s = String(raw).trim();
            if (/^\d{10,16}$/.test(s)) {
                const n = Number(s);
                ms = n < 1e12 ? n * 1000 : n;
            } else {
                const parsed = Date.parse(s);
                if (!Number.isNaN(parsed) && /^\d{4}-\d{2}-\d{2}/.test(s)) ms = parsed;
                else return s;
            }
        }
        if (!ms || !Number.isFinite(ms)) return '';
        const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
        if (diffSec < 90) return 'Just now';
        if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
        if (diffSec < 43200) return `${Math.floor(diffSec / 3600)}h ago`;
        const opts = includeSeconds
            ? { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }
            : { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' };
        return new Date(ms).toLocaleString([], opts);
    }

    function generateHeroName(realmKey = 'angband', lang = 'en') {
        const r = (realmKey || activeRealm || 'angband').toLowerCase();
        if (r === 'hengband') {
            const isJp = (lang === 'jp' || langMode === 'jp' || Math.random() < 0.65);
            const pool = isJp ? REALM_HERO_NAMES.hengband.japanese : REALM_HERO_NAMES.hengband.amberite;
            return pool[Math.floor(Math.random() * pool.length)];
        }
        if (Array.isArray(REALM_HERO_NAMES[r]) && REALM_HERO_NAMES[r].length > 0) {
            return REALM_HERO_NAMES[r][Math.floor(Math.random() * REALM_HERO_NAMES[r].length)];
        }
        return REALM_HERO_NAMES.angband[Math.floor(Math.random() * REALM_HERO_NAMES.angband.length)];
    }

    function generateSaveSlotName(baseName, realmKey = 'angband') {
        const r = (realmKey || activeRealm || 'angband').toLowerCase();
        const tag = CLIENT_REALM_TAGS[r] || r.slice(0, 4).toUpperCase();
        const base = (baseName && String(baseName).trim()) ? String(baseName).trim().replace(/[^a-zA-Z0-9_-]/g, '') : generateHeroName(r);
        const now = new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const mmdd = `${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
        const hhmm = `${pad2(now.getHours())}${pad2(now.getMinutes())}`;
        const existingSet = new Set(
            Array.isArray(loadedSaves)
                ? loadedSaves.map(s => String(s.filename || s.characterName || '').toLowerCase())
                : []
        );
        // Sil-Q truncates op_ptr->base_name / savefile names to 8 chars in C; keep -u slot names <= 8 chars so save & .owner.json match 1:1
        if (r === 'silq') {
            const pfx = base.slice(0, 2);
            const primarySilq = `SLQ_${pfx}${hhmm.slice(2)}`;
            if (!existingSet.has(primarySilq.toLowerCase())) return primarySilq;
            for (let attempt = 0; attempt < 25; attempt++) {
                const cand = `SLQ_${pfx}${String(Math.floor(10 + Math.random() * 90))}`;
                if (!existingSet.has(cand.toLowerCase())) return cand;
            }
            return `SLQ_${pfx}${pad2(now.getSeconds())}`;
        }
        const primaryCandidate = `${base.slice(0, 9)}_${tag}_${mmdd}_${hhmm}`;
        if (!existingSet.has(primaryCandidate.toLowerCase())) {
            return primaryCandidate;
        }
        for (let attempt = 0; attempt < 25; attempt++) {
            const suffix = Math.floor(10 + Math.random() * 90);
            const candidate = `${base.slice(0, 7)}_${tag}_${mmdd}_${hhmm}_${suffix}`;
            if (!existingSet.has(candidate.toLowerCase())) {
                return candidate;
            }
        }
        return `${base.slice(0, 7)}_${tag}_${mmdd}_${hhmm}`;
    }

    let hasEnteredPlay = false;
    let lastClientSnapshotMs = 0;
    let lastSnapshotDepth = null;
    let restoreSaveInFlight = false;

    let snapshotInFlight = false;
    let snapshotIdleTimer = null;
    const snapshotLastAttemptBySlot = new Map();
    async function snapshotClientSaveToIndexedDB(slotName, realmKey, opts = null) {
        if (snapshotInFlight || !slotName || engineMode === 'local' || typeof window === 'undefined' || !window.LocalSaveManager) return;
        const cleanSlot = String(slotName).replace(/\.sav$/i, '').trim();
        if (!cleanSlot) return;
        const effRealm = realmKey || activeRealm || 'angband';
        const forceSnap = Boolean(opts && opts.force);
        const snapKey = `${effRealm}:${cleanSlot}`;
        const nowMs = Date.now();
        if (!forceSnap && (nowMs - (snapshotLastAttemptBySlot.get(snapKey) || 0) < 25000)) return;
        snapshotLastAttemptBySlot.set(snapKey, nowMs);
        snapshotInFlight = true;
        try {
            const snapHeaders = (window.SaveVaultClient && typeof window.SaveVaultClient.buildAuthHeaders === 'function')
                ? window.SaveVaultClient.buildAuthHeaders(effRealm, cleanSlot)
                : {};
            const resp = await fetch(`/api/saves/${encodeURIComponent(cleanSlot)}?realm=${encodeURIComponent(effRealm)}&optional=1`, { headers: snapHeaders });
            if (!resp.ok || resp.status === 204) return;
            const buf = await resp.arrayBuffer();
            if (buf && buf.byteLength >= 36) {
                const bytes = new Uint8Array(buf);
                await window.LocalSaveManager.putSaveData(`${effRealm}:${cleanSlot}`, bytes);
            }
        } catch (_) {
        } finally {
            snapshotInFlight = false;
        }
    }

    async function restoreClientSaveToServer(slotName, realmKey) {
        if (restoreSaveInFlight || !slotName || typeof window === 'undefined' || !window.LocalSaveManager) return false;
        const cleanSlot = String(slotName).replace(/\.sav$/i, '').trim();
        if (!cleanSlot) return false;
        const effRealm = realmKey || activeRealm || 'angband';
        restoreSaveInFlight = true;
        try {
            let bytes = await window.LocalSaveManager.getSaveData(`${effRealm}:${cleanSlot}`);
            if (!bytes) {
                bytes = await window.LocalSaveManager.getSaveData(cleanSlot);
            }
            if (!bytes || bytes.byteLength < 36) return false;
            const ownerToken = localStorage.getItem(`angband3d_owner_${cleanSlot}`) ||
                               (network && network.currentChar ? localStorage.getItem(`angband3d_owner_${network.currentChar}`) : '') || '';
            const res = await fetch(`/api/saves/upload?realm=${encodeURIComponent(effRealm)}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'X-Save-Slot': cleanSlot,
                    'X-Character-Name': cleanSlot,
                    'X-Realm': effRealm,
                    'X-Owner-Token': ownerToken
                },
                body: bytes
            });
            if (res.ok) {
                const data = await res.json().catch(() => ({}));
                if (data && data.ownerToken) {
                    try { localStorage.setItem(`angband3d_owner_${cleanSlot}`, data.ownerToken); } catch (_) {}
                }
                const resolvedSlot = (data && data.filename) ? data.filename : cleanSlot;
                if (network) {
                    network.sessionId = null;
                    network.currentSave = resolvedSlot;
                    try {
                        localStorage.removeItem('angband3d_session_id');
                        localStorage.setItem('angband3d_session_save', resolvedSlot);
                    } catch (_) {}
                    network.connect(network.currentChar || resolvedSlot, false, resolvedSlot, effRealm);
                }
                return true;
            }
        } catch (err) {
            console.warn('[Angband3D] Failed to restore client save to server:', err);
        } finally {
            setTimeout(() => { restoreSaveInFlight = false; }, 2500);
        }
        return false;
    }

    function stepOfflineClientPrediction(cmd) {
        if (!lastFrame || lastFrame.phase !== 'play' || !lastFrame.map || !lastFrame.player) return;
        const keySpec = cmd.startsWith('key ') ? cmd.slice(4).trim().toLowerCase() : (cmd.startsWith('keys .') ? cmd.slice(6).trim() : null);
        if (!keySpec) return;
        const dirDeltaMap = {
            'up': { dx: 0, dy: -1 }, '8': { dx: 0, dy: -1 }, 'k': { dx: 0, dy: -1 },
            'down': { dx: 0, dy: 1 }, '2': { dx: 0, dy: 1 }, 'j': { dx: 0, dy: 1 },
            'left': { dx: -1, dy: 0 }, '4': { dx: -1, dy: 0 }, 'h': { dx: -1, dy: 0 },
            'right': { dx: 1, dy: 0 }, '6': { dx: 1, dy: 0 }, 'l': { dx: 1, dy: 0 },
            'home': { dx: -1, dy: -1 }, '7': { dx: -1, dy: -1 }, 'y': { dx: -1, dy: -1 },
            'pageup': { dx: 1, dy: -1 }, '9': { dx: 1, dy: -1 }, 'u': { dx: 1, dy: -1 },
            'end': { dx: -1, dy: 1 }, '1': { dx: -1, dy: 1 }, 'b': { dx: -1, dy: 1 },
            'pagedown': { dx: 1, dy: 1 }, '3': { dx: 1, dy: 1 }, 'n': { dx: 1, dy: 1 }
        };
        const delta = dirDeltaMap[keySpec];
        if (!delta) return;
        const px = lastFrame.player.x;
        const py = lastFrame.player.y;
        const nx = px + delta.dx;
        const ny = py + delta.dy;
        const rows = lastFrame.map.rows || [];
        if (ny < 0 || ny >= rows.length || nx < 0 || nx >= (lastFrame.map.w || 80)) return;
        const rowObj = rows[ny];
        if (!rowObj) return;
        const feat = rowObj.f ? parseInt(rowObj.f.substring(nx * 2, nx * 2 + 2), 16) : 0;
        const glyph = rowObj.g ? rowObj.g.charAt(nx) : ' ';
        const canFlyOpt = Boolean(lastFrame.player.levitating || lastFrame.player.flying);
        const isWall = (feat >= 15 && feat <= 22) || feat === 30 || feat === 2 || glyph === '#' || glyph === '%' || glyph === '+'
            || ((feat === 23 || feat === 41) && !canFlyOpt)
            || (feat === 29 && !canFlyOpt && !lastFrame.player.can_swim && !lastFrame.player.water_walking);
        if (isWall) return;
        const hasMonster = Array.isArray(lastFrame.monsters) && lastFrame.monsters.some(m => m && m.x === nx && m.y === ny && m.ml !== false);
        if (hasMonster) return;
        lastFrame.player.x = nx;
        lastFrame.player.y = ny;
        lastFrame.seq = (lastFrame.seq || 0) + 1;
        try {
            if (dungeon && typeof dungeon.updateDungeon === 'function') {
                dungeon.updateDungeon(lastFrame);
            }
            if (hud && typeof hud.update === 'function') {
                hud.update(lastFrame);
                sanitizeHudLegacyEmojis();
            }
            if (terminal && lastFrame.term && (needsTerminal(lastFrame) || forceTerminal)) {
                terminal.render(lastFrame.term);
            }
        } catch (_) {}
    }

    function sanitizeHudLegacyEmojis() {
        if (typeof document === 'undefined') return;
        const re = /[\u{1F300}-\u{1FAFF}]\uFE0E?\s*/gu;
        const ids = ['footer-light', 'footer-gear', 'char-realm-crest', 'btn-hud-realm', 'btn-footer-dpad'];
        for (let i = 0; i < ids.length; i++) {
            const el = document.getElementById(ids[i]);
            if (el && el.textContent && re.test(el.textContent)) {
                re.lastIndex = 0;
                if (ids[i] === 'btn-hud-realm') {
                    const ic = el.querySelector('.realm-icon');
                    if (ic && re.test(ic.textContent)) ic.textContent = '';
                } else {
                    el.textContent = el.textContent.replace(re, '');
                }
            }
        }
        const mft = document.querySelector('#message-feed-window .message-feed-title');
        if (mft && mft.textContent && re.test(mft.textContent)) {
            re.lastIndex = 0;
            mft.textContent = mft.textContent.replace(re, '').trim();
        }
    }

    function startNewRandomHero() {
        if (activeRealm === 'ryod') {
            ensureRyodForgeReady().then(() => {
                if (window.RyodForge && typeof window.RyodForge.quickRandomizeAndLaunch === 'function') {
                    window.RyodForge.quickRandomizeAndLaunch();
                } else {
                    const heroName = generateHeroName('ryod');
                    startGame({ charName: heroName, saveFile: generateSaveSlotName(heroName, 'ryod'), realm: 'ryod', isNew: true, autoBirth: true });
                }
            });
            return;
        }
        const heroName = generateHeroName(activeRealm);
        startGame({
            charName: heroName,
            saveFile: generateSaveSlotName(heroName, activeRealm),
            isNew: true,
            autoBirth: true
        });
    }

    function startNewCustomHero() {
        if (activeRealm === 'ryod') {
            if (appState === 'pauseMenu') returnToMainMenu();
            ensureRyodForgeReady().then(() => {
                if (window.RyodForge && typeof window.RyodForge.open === 'function') window.RyodForge.open();
            });
            return;
        }
        const heroName = generateHeroName(activeRealm);
        startGame({
            charName: heroName,
            saveFile: generateSaveSlotName(heroName, activeRealm),
            isNew: true,
            autoBirth: false
        });
    }

    // # ROOT-CAUSE: Drive the 220px SVG arcane loading wheel and radial progress arc via requestAnimationFrame (bypassing prefers-reduced-motion CSS suppression) and gate #loading-overlay strictly on initial game entry and between-levels depth transitions, never during normal same-level gameplay.
    let loadingCancelTimer = null;
    let sceneAssetGateSeq = 0;
    let sceneAssetGateInFlight = false;
    let sceneAssetGateFailsafe = null;
    function clearSceneAssetGateState() {
        sceneAssetGateInFlight = false;
        if (sceneAssetGateFailsafe) {
            clearTimeout(sceneAssetGateFailsafe);
            sceneAssetGateFailsafe = null;
        }
    }
    let loadingWheelRaf = null;
    let loadingDisplayPct = 10;
    let loadingTargetPct = 14;
    let loadingLastTickMs = 0;
    let loadingOuterDeg = 0;
    let loadingInnerDeg = 0;

    function applyLoadingWheelVisuals(pct, outerDeg, innerDeg) {
        // # ROOT-CAUSE: Animate SVG rune rings via stroke-dashoffset and comet orb via exact (cx, cy) trig coordinates on r=92 so all rings stay 100% concentric around (110, 110) regardless of CSS transform-origin rules.
        const clamped = Math.max(4, Math.min(100, pct));
        const fillEl = document.getElementById('loading-progress-fill');
        const nativeProg = document.getElementById('loading-native-progress');
        const arcEl = document.getElementById('loading-wheel-arc');
        const cometEl = document.getElementById('loading-wheel-comet');
        const pctEl = document.getElementById('loading-wheel-pct');
        const outerEl = document.getElementById('loading-svg-ring-outer');
        const innerEl = document.getElementById('loading-svg-ring-inner');
        const circumference = 578.05; // 2 * Math.PI * 92
        const rad = (clamped / 100) * Math.PI * 2;
        if (fillEl) fillEl.style.width = `${Math.round(clamped)}%`;
        if (nativeProg) nativeProg.value = Math.round(clamped);
        if (arcEl) arcEl.setAttribute('stroke-dashoffset', (circumference * (1 - clamped / 100)).toFixed(2));
        if (cometEl) {
            cometEl.setAttribute('cx', (110 + 92 * Math.sin(rad)).toFixed(2));
            cometEl.setAttribute('cy', (110 - 92 * Math.cos(rad)).toFixed(2));
        }
        if (pctEl) pctEl.textContent = `${Math.round(clamped)}%`;
        if (outerEl) outerEl.setAttribute('stroke-dashoffset', (-outerDeg * 1.8).toFixed(1));
        if (innerEl) innerEl.setAttribute('stroke-dashoffset', (-innerDeg * 1.4).toFixed(1));
    }

    function tickLoadingWheel(nowMs) {
        const overlay = loadingOverlay || document.getElementById('loading-overlay');
        if (!overlay || overlay.classList.contains('hidden')) {
            loadingWheelRaf = null;
            return;
        }
        const dt = loadingLastTickMs ? Math.min(0.1, Math.max(0.004, (nowMs - loadingLastTickMs) * 0.001)) : 0.016;
        loadingLastTickMs = nowMs;
        loadingOuterDeg = (loadingOuterDeg + dt * 68) % 360;
        loadingInnerDeg = (loadingInnerDeg - dt * 44) % 360;

        // Smoothly interpolate displayed percentage toward target, plus gentle sub-step creep while waiting on I/O
        const softCeiling = Math.min(95, loadingTargetPct + 12);
        if (loadingDisplayPct < loadingTargetPct) {
            loadingDisplayPct += Math.max(0.35, (loadingTargetPct - loadingDisplayPct) * Math.min(1, dt * 8.5));
        } else if (loadingDisplayPct < softCeiling) {
            loadingDisplayPct += dt * 3.2;
        }
        applyLoadingWheelVisuals(loadingDisplayPct, loadingOuterDeg, loadingInnerDeg);
        loadingWheelRaf = requestAnimationFrame(tickLoadingWheel);
    }

    function setLoadingCurtain(visible, stageText = null, progressPct = null) {
        const overlay = loadingOverlay || document.getElementById('loading-overlay');
        if (!overlay) return;
        const stageEl = document.getElementById('loading-stage-text');
        const cancelBtn = document.getElementById('btn-loading-cancel');
        if (cancelBtn && !cancelBtn.dataset.boundCancel) {
            cancelBtn.dataset.boundCancel = '1';
            cancelBtn.addEventListener('click', () => {
                window.gameSceneAssetsLoading = false;
                returnToMainMenu();
            });
        }
        if (visible) {
            const wasHidden = overlay.classList.contains('hidden');
            overlay.classList.remove('hidden');
            if (stageEl && stageText) {
                stageEl.textContent = stageText;
            }
            if (typeof progressPct === 'number') {
                if (wasHidden || progressPct < loadingTargetPct - 25) {
                    loadingDisplayPct = Math.max(6, progressPct - 4);
                }
                loadingTargetPct = Math.max(6, Math.min(100, progressPct));
            }
            applyLoadingWheelVisuals(loadingDisplayPct, loadingOuterDeg, loadingInnerDeg);
            if (!loadingWheelRaf && typeof requestAnimationFrame === 'function') {
                loadingLastTickMs = performance.now();
                loadingWheelRaf = requestAnimationFrame(tickLoadingWheel);
            }
            if (!loadingCancelTimer && cancelBtn) {
                cancelBtn.classList.add('hidden');
                loadingCancelTimer = setTimeout(() => {
                    loadingCancelTimer = null;
                    if (overlay && !overlay.classList.contains('hidden') && cancelBtn) {
                        cancelBtn.classList.remove('hidden');
                    }
                }, 6500);
            }
        } else {
            clearQuickBirthStallTimer();
            clearSceneAssetGateState();
            window.gameSceneAssetsLoading = false;
            if (loadingCancelTimer) {
                clearTimeout(loadingCancelTimer);
                loadingCancelTimer = null;
            }
            if (loadingWheelRaf) {
                cancelAnimationFrame(loadingWheelRaf);
                loadingWheelRaf = null;
            }
            loadingDisplayPct = 100;
            loadingTargetPct = 100;
            applyLoadingWheelVisuals(100, loadingOuterDeg, loadingInnerDeg);
            if (cancelBtn) cancelBtn.classList.add('hidden');
            overlay.classList.add('hidden');
        }
    }
    window.setLoadingCurtain = setLoadingCurtain;

    async function startGame(options) {
        appState = 'game';
        hasEnteredPlay = false;
        lastClientSnapshotMs = 0;
        lastSnapshotDepth = null;
        clearSceneAssetGateState();
        sceneAssetGateSeq++;
        window.gameSceneAssetsLoading = true;
        if (options && options.seed) window.__bootSeed = String(options.seed);
        syncDailySeedBadge();
        const chosenRealm = options.realm || activeRealm || 'angband';
        lastSpells = [];
        window.__deathBellPlayedForLife = false;
        if (chosenRealm === 'ryod') await ensureRyodForgeReady();
        ensureChronicleReady();
        const offlineNow = (typeof navigator !== 'undefined' && navigator.onLine === false);
        const preferredMode = resolvePreferredEngineMode(chosenRealm);
        if (engineMode !== preferredMode) {
            setEngineMode(preferredMode, false);
        }
        hideModals();
        setLoadingCurtain(true, engineMode === 'local' ? 'Initializing Instant Browser Realm...' : 'Connecting to Cloud Realm & Spawning Engine...', 14);
        await ensureEngine3DReady({ initGpu: true });
        if (dungeon && typeof dungeon.resetSessionState === 'function') {
            dungeon.resetSessionState();
        }
        // Keep the 0:00 -> 1:05 menu theme looping seamlessly through character creation / setup!
        // It will fade out automatically in network.onFrame once active 3D gameplay (phase === 'play') begins.
        if (audio && typeof audio.startMenuMusic === 'function') {
            audio.startMenuMusic();
        }
        await new Promise((r) => setTimeout(r, 20));
        if (appState !== 'game') return;
        if (window.__startWatchdog) clearTimeout(window.__startWatchdog);
        if (window.__localBootFallbackTimer) {
            clearTimeout(window.__localBootFallbackTimer);
            window.__localBootFallbackTimer = null;
        }
        cancelQuickBirth();
        wantBirthReview = Boolean(options && options.isNew && options.autoBirth && !options.skipReview);
        birthReviewActive = false;
        if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
            window.BirthReview.resetBanner();
        }
        quickBirthActive = !!options.autoBirth;
        quickBirthStep = 0;
        forceTerminal = false;
        lastFrame = null;
        if (window.__dungeonRenderer) {
            window.__dungeonRenderer.userPitchOffset = 0.0;
        }
        if (hud && typeof hud.resetMessages === 'function') {
            hud.resetMessages();
        }
        if (options.isNew) {
            if (window.chronicleManager && typeof window.chronicleManager.resetForNewCharacter === 'function') {
                window.chronicleManager.resetForNewCharacter({ name: options.charName });
            } else {
                chroniclePendingResetName = options.charName || '';
            }
        }
        if (engineMode === 'local' && options.saveFile && !options.isNew && window.SaveVaultClient && typeof window.SaveVaultClient.ensureLocalHydrated === 'function') {
            try {
                await window.SaveVaultClient.ensureLocalHydrated(chosenRealm, options.saveFile, window.LocalSaveManager);
            } catch (_) {}
        }
        if (window.SaveVaultClient && typeof window.SaveVaultClient.setHudVaultState === 'function') {
            const isIronman = window.__yasdPermadeathMode === 'ironman' || (typeof HudTelemetry !== 'undefined' && HudTelemetry.getPermadeathMode && HudTelemetry.getPermadeathMode() === 'ironman');
            window.SaveVaultClient.setHudVaultState(isIronman ? 'ironman' : (engineMode === 'cloud' ? 'synced' : 'local'));
        }
        if (chosenRealm === 'hengband') {
            try {
                await loadHengLang();
            } catch (err) {
                console.warn('[Angband3D] Failed to load Hengband language data prior to connect:', err);
            }
        }
        const manualBirthFlag = Boolean(options.isNew && !options.autoBirth);
        const connectBirthOpts = {
            customBirth: manualBirthFlag,
            randomBirth: Boolean(options.isNew && options.autoBirth),
            reviewBirth: Boolean(wantBirthReview)
        };
        // 3.5s Automatic Cloud Fallback if browser WASM/Worker fails to boot cleanly
        if (engineMode === 'local' && !offlineNow && !isApk && window.GameNetwork) {
            window.__localBootFallbackTimer = setTimeout(() => {
                window.__localBootFallbackTimer = null;
                if (appState === 'game' && engineMode === 'local' && !lastFrame) {
                    console.warn(`[Angband3D] Local engine boot exceeded 3.5s for "${chosenRealm}"; falling back to Cloud engine.`);
                    setLoadingCurtain(true, 'Switching to Cloud Realm Fallback...', 22);
                    setEngineMode('cloud', false);
                    network.connect(options.charName || 'Adventurer', !!options.isNew, options.saveFile || null, chosenRealm, connectBirthOpts);
                }
            }, 3500);
        }
        // Watchdog: If engine fails to respond or socket hangs after dictionary load, dismiss loading overlay and return to menu
        if (window.__startWatchdog) clearTimeout(window.__startWatchdog);
        window.__startWatchdog = setTimeout(() => {
            if (loadingOverlay && !loadingOverlay.classList.contains('hidden') && !lastFrame) {
                console.warn('[Angband3D] Game start watchdog: engine response timed out after 20s.');
                setLoadingCurtain(false);
                showRealmToast(`⚠️ Connection timed out while starting realm "${chosenRealm}". Please check server.`);
                returnToMainMenu();
            }
        }, 20000);
        network.connect(options.charName || 'Adventurer', !!options.isNew, options.saveFile || null, chosenRealm, connectBirthOpts);
    }

    async function reloadLastSave() {
        if (window.__yasdPermadeathMode === 'ironman' || (typeof HudTelemetry !== 'undefined' && HudTelemetry.getPermadeathMode && HudTelemetry.getPermadeathMode() === 'ironman')) {
            showRealmToast('☠ Ironman Permadeath Active — Checkpoints are sealed for fallen heroes.');
            return;
        }
        console.log('[Angband3D] Reloading last living save game after death...');
        if (hud) {
            hud.isDeadInPlay = false;
            if (typeof hud.hideDeathModal === 'function') {
                hud.hideDeathModal();
            }
        }
        try {
            // Disconnect and terminate the dead session cleanly so the server does not attempt to reconnect to it
            if (network && typeof network.leaveSession === 'function') {
                network.leaveSession();
            } else if (network) {
                network.disconnect();
            }
        } catch (_) {}
        // Identify which character/save to load
        const currentChar = (lastFrame && lastFrame.player && lastFrame.player.name)
            ? lastFrame.player.name
            : (network.currentChar || 'Adventurer');
        const realmParam = (network && network.currentRealm) || (window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : activeRealm) || 'angband';
        let targetSave = null;
        try {
            if (window.SaveVaultClient && typeof window.SaveVaultClient.listCheckpoints === 'function' && window.LocalSaveManager && typeof window.LocalSaveManager.putSaveData === 'function') {
                const cps = await window.SaveVaultClient.listCheckpoints(realmParam, currentChar);
                const bestCp = Array.isArray(cps) ? (cps.find(c => c.slot === 'living') || cps.find(c => c.slot === 'floor') || cps[0]) : null;
                if (bestCp && bestCp.bytes && bestCp.bytes.length > 0) {
                    await window.LocalSaveManager.putSaveData(currentChar, bestCp.bytes, realmParam);
                }
            }
            // Lazarus Checkpoint Restore: restore pre-death .living.sav on Cloud Vault if online
            window.__deathBellPlayedForLife = false;
            if (window.chronicleManager) {
                window.chronicleManager.characterDied = false;
                if (window.chronicleManager.filter) window.chronicleManager.filter.hasRecordedDeath = false;
            }
            try {
                const cleanSlot = String(currentChar || 'Adventurer').replace(/[^a-zA-Z0-9_.-]/g, '');
                const ownerTok = localStorage.getItem(`angband3d_owner_${cleanSlot}`) || localStorage.getItem(`angband3d_owner_${currentChar}`) || '';
                const restoreHeaders = (window.SaveVaultClient && typeof window.SaveVaultClient.buildAuthHeaders === 'function')
                    ? window.SaveVaultClient.buildAuthHeaders(realmParam, currentChar, ownerTok ? { 'X-Owner-Token': ownerTok } : {})
                    : (ownerTok ? { 'X-Owner-Token': ownerTok } : {});
                await fetch(`/api/saves/restore-checkpoint?realm=${encodeURIComponent(realmParam)}&char=${encodeURIComponent(currentChar)}`, {
                    method: 'POST',
                    headers: restoreHeaders
                });
            } catch (_) {}
            let saves = [];
            if (window.SaveVaultClient && typeof window.SaveVaultClient.listUnifiedSaves === 'function') {
                saves = await window.SaveVaultClient.listUnifiedSaves(realmParam, window.LocalSaveManager);
            } else if (engineMode === 'local' && window.LocalSaveManager) {
                saves = await LocalSaveManager.listSaves();
            } else {
                const res = await fetchRealmSavesList(realmParam);
                if (res.ok) {
                    const data = await res.json();
                    saves = data.saves || [];
                }
            }
            if (saves && saves.length > 0) {
                targetSave = saves.find(s =>
                    (s.characterName && s.characterName.toLowerCase() === currentChar.toLowerCase()) ||
                    (s.filename && s.filename.toLowerCase() === currentChar.toLowerCase()) ||
                    (s.filename && s.filename.toLowerCase().startsWith(currentChar.toLowerCase()))
                );
                if (!targetSave) {
                    targetSave = saves[0];
                }
            }
        } catch (e) {
            console.warn('[Angband3D] Failed to fetch save list for reload:', e);
        }
        if (targetSave) {
            console.log('[Angband3D] Reloading living save:', targetSave);
            startGame({
                charName: targetSave.characterName || currentChar || 'Adventurer',
                saveFile: targetSave.filename,
                isNew: false,
                autoBirth: false
            });
        } else {
            console.log('[Angband3D] No existing save found. Starting fresh hero...');
            startNewRandomHero();
        }
    }

    async function returnToMainMenu() {
        if (audio) audio.playMenuOpen();
        cancelQuickBirth();
        wantBirthReview = false;
        birthReviewActive = false;
        if (window.BirthReview && typeof window.BirthReview.resetBanner === 'function') {
            window.BirthReview.resetBanner();
        }
        window.__bootSeed = null;
        syncDailySeedBadge();
        if (window.__localBootFallbackTimer) {
            clearTimeout(window.__localBootFallbackTimer);
            window.__localBootFallbackTimer = null;
        }
        if (dungeon && typeof dungeon.resetSessionState === 'function') {
            dungeon.resetSessionState();
        }
        const wasPlay = currentPhase === 'play';
        const lastRealm = String((lastFrame && lastFrame.realm) || activeRealm || 'angband').toLowerCase();
        const isLastCEngine = lastRealm === 'angband' || lastRealm === 'silq' || lastRealm === 'frogcomposband' || lastRealm === 'hengband';
        const isDead = Boolean(hud && hud.isDeadInPlay) ||
                       Boolean(network && network.isDead) ||
                       Boolean(lastFrame && lastFrame.player && (lastFrame.player.dead || (lastFrame.player.hp !== undefined && (isLastCEngine ? (lastFrame.player.hp < 0) : (lastFrame.player.hp <= 0)) && lastFrame.player.hp_max > 0)));
        if (hud && typeof hud.hideDeathModal === 'function') {
            hud.hideDeathModal();
        }
        if (hud && typeof hud.resetMessages === 'function') {
            hud.resetMessages();
        }
        if (window.chronicleManager) {
            if (typeof window.chronicleManager.stopStoryPlayback === 'function') window.chronicleManager.stopStoryPlayback();
            if (typeof window.chronicleManager.hideWindow === 'function') window.chronicleManager.hideWindow();
        }
        const btnToggleChronicle = document.getElementById('btn-toggle-chronicle');
        if (btnToggleChronicle) btnToggleChronicle.style.display = 'none';
        if (window.__startWatchdog) {
            clearTimeout(window.__startWatchdog);
            window.__startWatchdog = null;
        }
        // # ROOT-CAUSE: Reset loading curtain and scene asset gate flags cleanly when returning to main menu.
        clearSceneAssetGateState();
        window.gameSceneAssetsLoading = false;
        sceneAssetGateSeq++;
        if (queueModal) queueModal.classList.add('hidden');
        stopQueueTipRotation();
        if (terminalContainer) terminalContainer.classList.add('hidden');
        setLoadingCurtain(false);
        if (pauseModal) pauseModal.classList.add('hidden');
        if (loadModal) loadModal.classList.add('hidden');
        if (demoModal) demoModal.classList.add('hidden');
        if (window.demoPlayer && typeof window.demoPlayer.close === 'function') window.demoPlayer.close();
        ['reticle-target-card', 'cursor-action-pill', 'entity-inspect-popover', 'prompt-mirror', 'directional-aim-rosette'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
        });
        if (hud && typeof hud.updateTargetInspector === 'function') hud.updateTargetInspector(null);
        lastFrame = null;
        window.__lastFrame = null;
        if (window.__app) window.__app.lastFrame = null;
        hasEnteredPlay = false;
        currentPhase = 'setup';
        showMainMenu();
        updateViewMode(null);
        try {
            if (wasPlay && !isDead) {
                if (network && typeof network.saveAndDisconnect === 'function') {
                    await network.saveAndDisconnect();
                } else if (network) {
                    network.sendCommand('save');
                    network.disconnect();
                }
            } else {
                // If exiting during character creation / setup or after death, immediately terminate and discard session without saving
                if (network && typeof network.leaveSession === 'function') {
                    network.leaveSession({ discard: !wasPlay });
                } else if (network) {
                    network.disconnect();
                }
            }
        } catch (_) {}
    }

    // Fast Tactile Tap Helper for Mobile / Touch Devices with swipe cancellation and click suppression
    // # ROOT-CAUSE: Only apply the 250ms ghost-tap guard to touch events (e.type !== 'click') while preserving lastTouchEndTime synthetic-click suppression, so rapid desktop mouse clicks on open/close toggles are never swallowed.
    function bindFastTap(el, fn) {
        if (!el || !fn) return;
        let lastActionTime = 0;
        let lastTouchEndTime = 0;
        let startX = 0, startY = 0, moved = false;
        const trigger = (e) => {
            if (el === splashOverlay && e && e.target && e.target.closest('a, button, input, select, #global-audio-bar, #quick-volume-popover, .sr-only-test-compat')) {
                return;
            }
            const now = Date.now();
            if (e && e.type !== 'click' && now - lastActionTime < 250) return;
            lastActionTime = now;
            if (e && e.cancelable && e.type !== 'click') e.preventDefault();
            if (window.DeviceProfile) window.DeviceProfile.triggerHaptic('light');
            fn(e);
        };
        el.addEventListener('touchstart', (e) => {
            if (e.touches && e.touches.length === 1) {
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                moved = false;
            }
        }, { passive: true });
        el.addEventListener('touchmove', (e) => {
            if (e.touches && e.touches.length === 1) {
                const dx = Math.abs(e.touches[0].clientX - startX);
                const dy = Math.abs(e.touches[0].clientY - startY);
                if (dx > 10 || dy > 10) moved = true;
            }
        }, { passive: true });
        el.addEventListener('touchend', (e) => {
            lastTouchEndTime = Date.now();
            if (!moved) {
                trigger(e);
            }
            moved = false;
        }, { passive: false });
        el.addEventListener('touchcancel', () => {
            lastTouchEndTime = Date.now();
            moved = false;
        }, { passive: true });
        el.addEventListener('click', (e) => {
            if (Date.now() - lastTouchEndTime < 500) return; // Suppress synthetic click from touch
            trigger(e);
        });
    }

    // WS82 Pillar 8 Onboarding Hierarchy:
    // Splash Screen -> Realm Collector Card Carousel -> Realm-Attuned Main Menu -> Character Creation -> Play
    function enterFromSplash() {
        if (appState !== 'splash') return;
        showMainMenu();
    }

    // Attach DOM event listeners for splash billboard & compatibility buttons
    if (splashOverlay) {
        bindFastTap(splashOverlay, (e) => {
            if (e && e.target && e.target.closest('a, button, input, select, #global-audio-bar, #quick-volume-popover, .sr-only-test-compat')) return;
            enterFromSplash();
        });
    }
    const btnSplashStart = document.getElementById('btn-splash-start');
    if (btnSplashStart) bindFastTap(btnSplashStart, () => enterFromSplash());

    const btnSplashQuickStart = document.getElementById('btn-splash-quick-start');
    if (btnSplashQuickStart) {
        bindFastTap(btnSplashQuickStart, () => {
            showMainMenu();
            activateMenuItem(1); // Option [2]: Quick Start (Random Hero)
        });
    }

    const btnSplashLoadSave = document.getElementById('btn-splash-load-save');
    if (btnSplashLoadSave) {
        bindFastTap(btnSplashLoadSave, () => {
            showMainMenu();
            const panel = document.getElementById('main-menu-saves-panel');
            if (panel) {
                panel.classList.remove('hidden');
                panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } else {
                showLoadMenu(false);
            }
        });
    }

    // Keyboard shortcuts for splash screen: [Q] Quick Start, [L] Saved Chronicles, or any key to enter Realm Selector
    window.addEventListener('keydown', (e) => {
        if (appState === 'splash') {
            if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#global-audio-bar, #quick-volume-popover, a, button, input, select')) {
                return;
            }
            if (e.key === 'q' || e.key === 'Q') {
                e.preventDefault();
                const btnQuick = document.getElementById('btn-splash-quick-start');
                if (btnQuick) btnQuick.click();
                else showMainMenu();
            } else if ((e.key === 'l' || e.key === 'L') && activeRealm !== 'hengband') {
                e.preventDefault();
                const btnLoad = document.getElementById('btn-splash-load-save');
                if (btnLoad) btnLoad.click();
                else showMainMenu();
            } else if (!e.ctrlKey && !e.altKey && !e.metaKey && !['Shift', 'Control', 'Alt', 'Meta', 'F5', 'F12'].includes(e.key)) {
                e.preventDefault();
                enterFromSplash();
            }
        }
    });

    const btnSplashMenu = document.getElementById('btn-splash-menu');
    if (btnSplashMenu) bindFastTap(btnSplashMenu, () => showMainMenu());

    // Splash screen 4 interactive realm cards
    const splashCards = document.querySelectorAll('.splash-realm-card');
    splashCards.forEach((card) => {
        const rKey = card.dataset.realm;
        bindFastTap(card, () => {
            if (rKey) {
                selectRealm(rKey, false);
            }
        });
        card.addEventListener('dblclick', () => {
            if (rKey) {
                selectRealm(rKey, false);
                showMainMenu();
            }
        });
    });

    const splashHengbandLang = document.getElementById('splash-hengband-lang-select');
    if (splashHengbandLang) {
        splashHengbandLang.addEventListener('change', (e) => {
            setLanguageMode(e.target.value);
        });
    }

    [['btn-splash-guide', 0], ['btn-splash-features', 2], ['btn-splash-chronicle', 2], ['btn-splash-protips', 5], ['btn-splash-credits', 7]].forEach(([id, tab]) => {
        const el = document.getElementById(id);
        if (el) bindFastTap(el, () => showGuide(tab, 'splash'));
    });

    const btnSplashDemo = document.getElementById('btn-splash-demo');
    if (btnSplashDemo) {
        if (isStandaloneApp()) {
            btnSplashDemo.innerHTML = '<kbd>[D]</kbd> 🎬 Gameplay Demo <span style="font-size:11px; opacity:0.85; margin-left:2px;">(Web ↗)</span>';
            btnSplashDemo.title = 'Watch official narrated 1080p gameplay showcase on yasd3d.com (opens in default web browser)';
        }
        bindFastTap(btnSplashDemo, () => showDemoModal('splash'));
    }

    const btnSplashStandalone = document.getElementById('btn-splash-standalone');
    if (btnSplashStandalone) bindFastTap(btnSplashStandalone, () => showPWAModal('splash'));

    const splashNoticeDownload = document.getElementById('splash-notice-download');
    if (splashNoticeDownload) bindFastTap(splashNoticeDownload, () => showPWAModal('splash'));

    // Main Menu utility bar buttons ([5] Guide, [6] Downloads, [7] Credits)
    const menuDockBtns = document.querySelectorAll('.main-menu-header-tools .menu-dock-btn[data-index], .main-menu-secondary-dock .menu-dock-btn[data-index]');
    menuDockBtns.forEach((btn) => {
        if (btn.id === 'btn-menu-pwa') return; // bound explicitly below
        const idx = parseInt(btn.dataset.index, 10);
        if (Number.isFinite(idx)) bindFastTap(btn, () => activateMenuItem(idx));
    });

    const btnMenuPwa = document.getElementById('btn-menu-pwa');
    if (btnMenuPwa) bindFastTap(btnMenuPwa, () => showPWAModal('mainMenu'));

    const btnMenuDemo = document.getElementById('btn-menu-demo');
    if (btnMenuDemo) {
        if (isStandaloneApp()) {
            const label = btnMenuDemo.querySelector('.menu-label');
            const desc = btnMenuDemo.querySelector('.menu-desc');
            if (label) label.textContent = '🎬 Gameplay Demo & Feature Showcase (Web ↗)';
            if (desc) desc.textContent = 'Opens the official 1080p narrated showcase on yasd3d.com in your web browser.';
        }
        bindFastTap(btnMenuDemo, () => showDemoModal('mainMenu'));
    }

    function launchDailySeededDescent() {
        const utcDay = new Date().toISOString().slice(0, 10);
        const effRealm = activeRealm || 'angband';
        const raw = `DAILY:${utcDay}:${effRealm}`;
        let h = 2166136261 >>> 0;
        for (let i = 0; i < raw.length; i++) {
            h ^= raw.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        const dailySeed = h.toString(36).toUpperCase();
        window.__bootSeed = dailySeed;
        syncDailySeedBadge();
        showRealmToast(`📅 Daily Seeded Descent (${utcDay} • Seed ${dailySeed})`);
        startGame({ realm: effRealm, isNew: true, autoBirth: true, seed: dailySeed, charName: 'DailyHero' });
    }

    [['btn-menu-guide', () => showGuide(0, 'mainMenu')], ['btn-menu-credits', () => showGuide(7, 'mainMenu')], ['btn-menu-fullscreen', () => { if (input && typeof input.toggleFullscreen === 'function') input.toggleFullscreen(); }], ['btn-menu-realms', () => { if (appState === 'realmModal' || (realmModal && !realmModal.classList.contains('hidden'))) hideRealmSelector(); else showRealmSelector('mainMenu'); }], ['btn-menu-daily-seed', () => launchDailySeededDescent()], ['btn-menu-ryod-forge', async () => { if (activeRealm !== 'ryod') selectRealm('ryod', false); await ensureRyodForgeReady(); if (window.RyodForge && typeof window.RyodForge.open === 'function') window.RyodForge.open(); }], ['btn-menu-ryod-main', async () => { if (activeRealm !== 'ryod') selectRealm('ryod', false); await ensureRyodForgeReady(); if (window.RyodForge && typeof window.RyodForge.open === 'function') window.RyodForge.open(); }], ['btn-menu-ryod-quick', async () => { if (activeRealm !== 'ryod') selectRealm('ryod', false); await ensureRyodForgeReady(); if (window.RyodForge && typeof window.RyodForge.quickRandomizeAndLaunch === 'function') window.RyodForge.quickRandomizeAndLaunch(); }]].forEach(([id, fn]) => {
        const el = document.getElementById(id);
        if (el) bindFastTap(el, fn);
    });
    const menuRealmSelect = document.getElementById('main-menu-realm-select');
    if (menuRealmSelect) {
        menuRealmSelect.addEventListener('change', (e) => {
            if (e.target && e.target.value) {
                selectRealm(e.target.value, false);
                if (audio && typeof audio.playMenuNav === 'function') audio.playMenuNav();
            }
        });
    }
    const menuHengbandLang = document.getElementById('main-menu-hengband-lang-select');
    if (menuHengbandLang) {
        menuHengbandLang.addEventListener('change', (e) => {
            if (e.target && e.target.value) {
                setLanguageMode(e.target.value);
            }
        });
    }
    const btnSplashRealms = document.getElementById('btn-splash-realms');
    if (btnSplashRealms) bindFastTap(btnSplashRealms, (e) => { if (e && e.stopPropagation) e.stopPropagation(); showRealmSelector('splash'); });
    const btnSplashCommands = document.getElementById('btn-splash-commands');
    if (btnSplashCommands) bindFastTap(btnSplashCommands, (e) => { if (e && e.stopPropagation) e.stopPropagation(); showCommandPalette('splash'); });

    // Inline 1-click realm switcher pills inside Main Menu
    const menuRealmPills = document.querySelectorAll('.realm-pill-btn[data-switch-realm]');
    menuRealmPills.forEach((pill) => {
        const rKey = pill.dataset.switchRealm;
        bindFastTap(pill, () => {
            if (rKey) {
                selectRealm(rKey, false);
                if (audio && typeof audio.playMenuNav === 'function') audio.playMenuNav();
            }
        });
    });

    // Main Menu compatibility alias buttons & integrated saves panel controls
    const btnMenuLoadSave = document.getElementById('btn-menu-load-save');
    if (btnMenuLoadSave) bindFastTap(btnMenuLoadSave, () => {
        const panel = document.getElementById('main-menu-saves-panel');
        if (panel) {
            panel.classList.toggle('hidden');
            if (!panel.classList.contains('hidden')) {
                panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        } else {
            showLoadMenu(false);
        }
    });

    [['btn-menu-quick-start', () => activateMenuItem(1)], ['btn-menu-new-game', () => activateMenuItem(2)], ['btn-menu-switch-realm', () => showSplash()], ['btn-menu-how-to-play', () => showGuide(0, 'mainMenu')], ['btn-menu-controls', () => showGuide(4, 'mainMenu')], ['btn-menu-audio', () => { if (audio && typeof audio.toggleMute === 'function') { audio.toggleMute(); syncAudioUI(); } }], ['btn-menu-saves-close', () => { const p = document.getElementById('main-menu-saves-panel'); if (p) p.classList.add('hidden'); }], ['btn-menu-saves-refresh', () => { checkSaves(); fetchAndRenderSaves(); }]].forEach(([id, fn]) => {
        const el = document.getElementById(id);
        if (el) bindFastTap(el, fn);
    });

    const inputMenuUploadSave = document.getElementById('input-menu-upload-save');
    if (inputMenuUploadSave) {
        inputMenuUploadSave.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                uploadSave(e.target.files[0]);
            }
        });
    }

    const btnLoadRealmSwitch = document.getElementById('btn-load-realm-switch');
    if (btnLoadRealmSwitch) bindFastTap(btnLoadRealmSwitch, () => showRealmSelector('loadMenu'));

    const btnHudRealm = document.getElementById('btn-hud-realm');
    if (btnHudRealm) {
        bindFastTap(btnHudRealm, () => {
            const realm = REALM_DATA[activeRealm] || REALM_DATA.angband;
            showRealmToast(`Active Realm: ${realm.name} • Locked during active dungeon descent.`);
        });
    }

    const btnCommandPalette = document.getElementById('btn-command-palette');
    if (btnCommandPalette) {
        bindFastTap(btnCommandPalette, () => {
            if (typeof window.__toggleCategorizedActionPopover === 'function') {
                window.__toggleCategorizedActionPopover();
            } else {
                showCommandPalette('game');
            }
        });
    }
    const btnTermGrimoireToggle = document.getElementById('btn-term-grimoire-toggle');
    if (btnTermGrimoireToggle) {
        bindFastTap(btnTermGrimoireToggle, () => {
            if (window.RealmGrimoireDeck && typeof window.RealmGrimoireDeck.toggleMode === 'function') {
                window.RealmGrimoireDeck.toggleMode();
                updateTerminalToolbar(lastFrame);
            }
        });
    }

    // Audio Volume & Mute Control Synchronization
    // # ROOT-CAUSE: Update --slider-pct CSS custom property on every volume slider and never overwrite el.value on document.activeElement so active slider dragging is 100% smooth without pointer jitter.
    function syncAudioUI() {
        if (!audio) return;
        const isMuted = audio.isMuted();
        const volPct = Math.round(audio.getMasterVolume() * 100);
        const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
        const setVal = (id, val, mutedFlag = false) => {
            const el = document.getElementById(id);
            if (!el) return;
            if (typeof document === 'undefined' || document.activeElement !== el) {
                el.value = val;
            }
            const effPct = mutedFlag ? 0 : Math.max(0, Math.min(100, Number(val) || 0));
            if (el.style && typeof el.style.setProperty === 'function') {
                el.style.setProperty('--slider-pct', `${effPct}%`);
            }
        };
        // # ROOT-CAUSE: Update .sound-icon/.sound-label via .textContent instead of .innerHTML so child spans are never detached during click events and CWE-79 checks pass.
        const setIconLabel = (btn, iconSel, iconId, labelSel, labelTxt) => {
            if (!btn) return;
            const ic = typeof btn.querySelector === 'function' ? btn.querySelector(iconSel) : null;
            const lb = typeof btn.querySelector === 'function' ? btn.querySelector(labelSel) : null;
            if (ic) {
                const useEl = typeof ic.querySelector === 'function' ? ic.querySelector('use') : null;
                if (useEl) useEl.setAttribute('href', `#${iconId}`);
                else ic.textContent = '';
            }
            if (lb) lb.textContent = labelTxt;
            else if (!ic) btn.textContent = labelTxt;
        };
        const setMuteBtnLabel = (btn, iconId, labelTxt, pressed, titleTxt) => {
            if (!btn) return;
            const svgEl = typeof btn.querySelector === 'function' ? btn.querySelector('svg') : null;
            if (svgEl) {
                const useEl = typeof svgEl.querySelector === 'function' ? svgEl.querySelector('use') : null;
                if (useEl) useEl.setAttribute('href', `#${iconId}`);
                const spanEl = typeof btn.querySelector === 'function' ? btn.querySelector('span') : null;
                if (spanEl) {
                    spanEl.textContent = labelTxt;
                } else {
                    const txtNode = Array.from(btn.childNodes || []).find((n) => n && n.nodeType === 3 && n.textContent.trim().length > 0);
                    if (txtNode) txtNode.textContent = ` ${labelTxt}`;
                    else if (typeof document !== 'undefined') btn.appendChild(document.createTextNode(` ${labelTxt}`));
                }
            } else {
                btn.textContent = labelTxt;
            }
            btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
            btn.title = titleTxt;
            btn.classList.toggle('muted', pressed);
        };
        const btnSound = document.getElementById('btn-sound');
        if (btnSound) {
            setIconLabel(btnSound, '.sound-icon', isMuted ? 'ico-mute' : 'ico-audio', '.sound-label', isMuted ? 'Muted' : 'Sound');
            btnSound.title = isMuted ? 'Unmute Sound' : 'Mute Sound';
            btnSound.classList.toggle('muted', isMuted);
        }
        const isMusicMuted = (typeof audio.isMusicMuted === 'function') ? audio.isMusicMuted() : false;
        const musicPct = Math.round(((typeof audio.getMusicVolume === 'function') ? audio.getMusicVolume() : 0.85) * 100);
        const effMusicMuted = isMuted || isMusicMuted;
        const btnTopMusic = document.getElementById('btn-top-music');
        if (btnTopMusic) {
            setIconLabel(btnTopMusic, '.music-icon', effMusicMuted ? 'ico-mute' : 'ico-spark', '.music-label', effMusicMuted ? 'No Music' : 'Music');
            btnTopMusic.title = effMusicMuted ? 'Unmute Music' : 'Mute Music';
            btnTopMusic.classList.toggle('muted', effMusicMuted);
        }
        setVal('volume-slider', volPct, isMuted);
        setTxt('volume-label', isMuted ? '0%' : `${volPct}%`);
        setTxt('popover-vol-badge', isMuted ? 'Muted' : `${volPct}%`);
        setVal('popover-volume-slider', volPct, isMuted);
        const btnPopoverMute = document.getElementById('btn-popover-mute');
        if (btnPopoverMute) {
            setMuteBtnLabel(btnPopoverMute, isMuted ? 'ico-mute' : 'ico-audio', isMuted ? 'Sound: OFF' : 'Sound: ON', isMuted, isMuted ? 'Unmute Sound' : 'Mute Sound');
        }
        const btnPopoverMusicMute = document.getElementById('btn-popover-music-mute');
        if (btnPopoverMusicMute) {
            btnPopoverMusicMute.textContent = effMusicMuted ? 'Music: OFF' : 'Music: ON';
            btnPopoverMusicMute.classList.toggle('muted', effMusicMuted);
        }
        setTxt('popover-music-badge', effMusicMuted ? 'Muted' : `${musicPct}%`);
        setVal('popover-music-slider', musicPct, effMusicMuted);
        const chronAudio = window.chronicleManager && window.chronicleManager.audio;
        let voiceMutedByPref = true;
        try { voiceMutedByPref = localStorage.getItem('angband_chronicle_muted') !== 'false'; } catch (_) {}
        const isVoiceMuted = isMuted || voiceMutedByPref || Boolean(chronAudio && (chronAudio.muted || (typeof chronAudio.isMuted === 'function' && chronAudio.isMuted())));
        const voiceVol = (chronAudio && typeof chronAudio.getVoiceVolume === 'function')
            ? chronAudio.getVoiceVolume()
            : (parseFloat(localStorage.getItem('angband3d_tome_voice_volume')) || 1.0);
        const voicePct = Math.round(voiceVol * 100);
        setTxt('popover-voice-badge', isVoiceMuted ? 'Off' : `${voicePct}%`);
        setVal('popover-voice-slider', isVoiceMuted ? 0 : voicePct, isVoiceMuted);
        const sfxVol = (audio && typeof audio.getSfxVolume === 'function') ? audio.getSfxVolume() : 1.0;
        const sfxPct = Math.round(sfxVol * 100);
        setTxt('popover-sfx-badge', isMuted ? '0%' : `${sfxPct}%`);
        setVal('popover-sfx-slider', sfxPct, isMuted);
        let savedRevLevel = NaN;
        try { savedRevLevel = parseFloat(localStorage.getItem('angband3d_reverb_level')); } catch (_) {}
        const revLvl = (typeof audio.reverbLevel === 'number')
            ? audio.reverbLevel
            : (!isNaN(savedRevLevel) ? savedRevLevel
                : (chronAudio && typeof chronAudio.reverbWet === 'number'
                    ? Math.min(1, chronAudio.reverbWet / 0.35)
                    : Math.min(1, (parseFloat(localStorage.getItem('angband_chronicle_reverb')) || 0.10) / 0.35)));
        const revPct = Math.max(0, Math.min(100, Math.round(revLvl * 100)));
        setTxt('popover-reverb-badge', `${revPct}%`);
        setVal('popover-reverb-slider', revPct, false);
        document.querySelectorAll('.vol-preset-btn').forEach(btn => {
            const bVol = parseInt(btn.dataset.vol, 10);
            btn.classList.toggle('active', (isMuted && bVol === 0) || (!isMuted && bVol === volPct));
        });
        const btnPauseMute = document.getElementById('btn-pause-mute');
        if (btnPauseMute) {
            setMuteBtnLabel(btnPauseMute, isMuted ? 'ico-mute' : 'ico-audio', isMuted ? 'Sound: OFF' : 'Sound: ON', isMuted, isMuted ? 'Unmute Sound' : 'Mute Sound');
        }
        setVal('pause-volume-slider', volPct, isMuted);
        setTxt('pause-volume-label', isMuted ? '0%' : `${volPct}%`);
        const btnPauseMusicMute = document.getElementById('btn-pause-music-mute');
        if (btnPauseMusicMute) {
            setMuteBtnLabel(btnPauseMusicMute, effMusicMuted ? 'ico-mute' : 'ico-spark', effMusicMuted ? 'Music: OFF' : 'Music: ON', effMusicMuted, effMusicMuted ? 'Unmute Music' : 'Mute Music');
        }
        setVal('pause-music-slider', musicPct, effMusicMuted);
        setTxt('pause-music-label', effMusicMuted ? '0%' : `${musicPct}%`);
        // # ROOT-CAUSE: Synchronize #btn-term-audio-mute in syncAudioUI() and wire #btn-global-audio-config, #btn-term-audio-mute, #btn-term-audio-config, #btn-load-close-x, and #btn-pause-close-x.
        const btnTermMute = document.getElementById('btn-term-audio-mute');
        if (btnTermMute) {
            const tmUse = typeof btnTermMute.querySelector === 'function' ? btnTermMute.querySelector('use') : null;
            if (tmUse) tmUse.setAttribute('href', isMuted ? '#ico-mute' : '#ico-audio');
            else btnTermMute.textContent = isMuted ? 'OFF' : 'ON';
            btnTermMute.title = isMuted ? 'Unmute Sound (Ctrl+M)' : 'Mute Sound (Ctrl+M)';
            btnTermMute.classList.toggle('muted', isMuted);
        }
        const btnGlobalSound = document.getElementById('btn-global-sound');
        if (btnGlobalSound) {
            setIconLabel(btnGlobalSound, '.sound-icon', isMuted ? 'ico-mute' : 'ico-audio', '.sound-label', isMuted ? 'Muted' : 'Sound');
            btnGlobalSound.title = isMuted ? 'Unmute All Sound (M)' : 'Mute All Sound (M)';
            btnGlobalSound.classList.toggle('muted', isMuted);
        }
        setVal('global-volume-slider', volPct, isMuted);
        setTxt('global-volume-label', isMuted ? '0%' : `${volPct}%`);
        const btnGlobalMusic = document.getElementById('btn-global-music');
        if (btnGlobalMusic) {
            setIconLabel(btnGlobalMusic, '.music-icon', effMusicMuted ? 'ico-mute' : 'ico-spark', '.music-label', effMusicMuted ? 'Music Off' : 'Music');
            btnGlobalMusic.title = effMusicMuted ? 'Unmute Music' : 'Mute Music';
            btnGlobalMusic.classList.toggle('muted', effMusicMuted);
        }
        setVal('global-music-slider', musicPct, effMusicMuted);
        setTxt('global-music-label', effMusicMuted ? '0%' : `${musicPct}%`);
        if (audio && typeof audio.getMusicState === 'function') {
            const mState = audio.getMusicState();
            const npEl = document.getElementById('popover-music-now-playing');
            if (npEl) {
                const modeBadge = mState.mode === 'auto' ? 'Auto' : (mState.mode === 'shuffle' ? 'Shuffle' : 'Manual');
                npEl.textContent = effMusicMuted ? 'Music Muted' : `${modeBadge}: ${mState.trackTitle || 'YASD Theme Song'}`;
            }
            const credEl = document.getElementById('popover-music-credit');
            if (credEl) {
                credEl.textContent = `${mState.artist || 'HURT RECORD'} • ${mState.license || 'CC-BY / CC0'}`;
                credEl.title = `${mState.trackTitle || ''} — ${mState.artist || ''} (${mState.license || ''})`;
            }
            const playBtn = document.getElementById('btn-music-playpause');
            if (playBtn) playBtn.textContent = (mState.playing && !effMusicMuted) ? '⏸' : '▶';
            const shufBtn = document.getElementById('btn-music-shuffle');
            if (shufBtn) shufBtn.classList.toggle('active', Boolean(mState.shuffle));
            const resumeDefaultBtn = document.getElementById('btn-music-resume-default');
            if (resumeDefaultBtn) {
                const isAutoDefault = (mState.mode === 'auto' && !mState.shuffle);
                resumeDefaultBtn.classList.toggle('active', isAutoDefault);
                resumeDefaultBtn.textContent = isAutoDefault
                    ? '✓ Default Auto Music Active'
                    : '🎭 Resume Default Music (Auto)';
            }
            const selEl = document.getElementById('popover-music-track-select');
            if (selEl) {
                if (!selEl.dataset.populated && typeof audio.getMusicCatalog === 'function') {
                    const cat = audio.getMusicCatalog();
                    const optGroup = document.createElement('optgroup');
                    optGroup.label = `All Realm Tracks (${cat.length})`;
                    cat.forEach((tr) => {
                        const opt = document.createElement('option');
                        opt.value = tr.id;
                        opt.textContent = `${tr.title} — ${tr.artist || 'HURT RECORD'} [${tr.category || tr.mood || 'realm'}]`;
                        optGroup.appendChild(opt);
                    });
                    selEl.appendChild(optGroup);
                    selEl.dataset.populated = '1';
                }
                const targetVal = mState.mode === 'track' ? mState.trackId : mState.mode;
                if (targetVal && selEl.value !== targetVal) selEl.value = targetVal;
            }
        }
    }
    window.__syncAudioUI = syncAudioUI;

    // Background Music Jukebox Controls (#quick-volume-popover)
    const btnMusicPrev = document.getElementById('btn-music-prev');
    if (btnMusicPrev) {
        bindFastTap(btnMusicPrev, () => {
            if (audio && typeof audio.prevMusicTrack === 'function') {
                audio.unlock(true);
                audio.prevMusicTrack();
                syncAudioUI();
                showQuickVolumePopover();
            }
        });
    }
    const btnMusicPlayPause = document.getElementById('btn-music-playpause');
    if (btnMusicPlayPause) {
        bindFastTap(btnMusicPlayPause, () => {
            if (audio && typeof audio.toggleMusicPlayPause === 'function') {
                audio.unlock(true);
                audio.toggleMusicPlayPause();
                syncAudioUI();
                showQuickVolumePopover();
            }
        });
    }
    const btnMusicNext = document.getElementById('btn-music-next');
    if (btnMusicNext) {
        bindFastTap(btnMusicNext, () => {
            if (audio && typeof audio.nextMusicTrack === 'function') {
                audio.unlock(true);
                audio.nextMusicTrack();
                syncAudioUI();
                showQuickVolumePopover();
            }
        });
    }
    const btnMusicShuffle = document.getElementById('btn-music-shuffle');
    if (btnMusicShuffle) {
        bindFastTap(btnMusicShuffle, () => {
            if (audio && typeof audio.toggleMusicShuffle === 'function') {
                audio.unlock(true);
                audio.toggleMusicShuffle();
                syncAudioUI();
                showQuickVolumePopover();
            }
        });
    }
    const btnMusicResumeDefault = document.getElementById('btn-music-resume-default');
    if (btnMusicResumeDefault) {
        bindFastTap(btnMusicResumeDefault, () => {
            if (audio) {
                audio.unlock(true);
                if (typeof audio.resumeDefaultMusic === 'function') {
                    audio.resumeDefaultMusic();
                } else if (typeof audio.setMusicMode === 'function') {
                    audio.setMusicMode('auto');
                }
                syncAudioUI();
                showQuickVolumePopover();
            }
        });
    }
    const musicTrackSelect = document.getElementById('popover-music-track-select');
    if (musicTrackSelect) {
        ['click', 'mousedown', 'touchstart'].forEach((ev) => musicTrackSelect.addEventListener(ev, (e) => {
            e.stopPropagation();
            clearTimeout(popoverDismissTimer);
        }, { passive: true }));
        musicTrackSelect.addEventListener('change', (e) => {
            e.stopPropagation();
            if (audio && typeof audio.setMusicMode === 'function') {
                audio.unlock(true);
                if (audio.isMusicMuted && audio.isMusicMuted()) audio.setMusicMute(false);
                audio.setMusicMode(musicTrackSelect.value);
                syncAudioUI();
                showQuickVolumePopover();
            }
        });
    }

    // Audio Configuration Popover Drawer Lifecycle
    // # ROOT-CAUSE: Remove the 7500ms auto-close timer and the broken mouseleave -> showQuickVolumePopover() listener (which re-opened the popover on the same frame when clicking ✕ or ⚙), and decouple #btn-sound (instant Global Mute on HUD) from #btn-sound-config (deterministic open/close toggle for #quick-volume-popover underneath).
    let popoverDismissTimer = null;
    const AUDIO_CFG_BTN_IDS = ['btn-sound-config', 'btn-global-audio-config', 'btn-term-audio-config', 'btn-menu-audio-settings', 'btn-sanctum-audio-config', 'btn-pause-audio-mixer', 'btn-top-music'];
    function setConfigBtnExpanded(isOpen) {
        AUDIO_CFG_BTN_IDS.forEach((id) => {
            const cfgBtn = document.getElementById(id);
            if (cfgBtn) {
                cfgBtn.classList.toggle('active', Boolean(isOpen));
                cfgBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            }
        });
    }

    function positionQuickVolumePopover(anchorEl) {
        const pop = document.getElementById('quick-volume-popover');
        if (!pop) return;
        const rect = anchorEl && typeof anchorEl.getBoundingClientRect === 'function' ? anchorEl.getBoundingClientRect() : null;
        if (rect && rect.width > 0 && rect.height > 0 && typeof window !== 'undefined') {
            const margin = 12;
            const popW = Math.min(352, window.innerWidth - margin * 2);
            const rightPx = Math.max(margin, Math.min(window.innerWidth - popW - margin, window.innerWidth - rect.right));
            const topPx = Math.max(margin, Math.min(window.innerHeight - 180, rect.bottom + 8));
            pop.style.top = `${Math.round(topPx)}px`;
            pop.style.right = `${Math.round(rightPx)}px`;
            pop.style.left = 'auto';
        } else if (pop.classList.contains('hidden')) {
            pop.style.top = '';
            pop.style.right = '';
            pop.style.left = '';
        }
    }

    function showQuickVolumePopover(anchorEl = null) {
        const pop = document.getElementById('quick-volume-popover');
        if (!pop) return;
        clearTimeout(popoverDismissTimer);
        positionQuickVolumePopover(anchorEl);
        pop.classList.remove('hidden');
        if (typeof pop.showPopover === 'function' && !pop.matches(':popover-open')) {
            try { pop.showPopover({ source: anchorEl || undefined }); } catch (_) {}
        }
        setConfigBtnExpanded(true);
    }

    function hideQuickVolumePopover() {
        const pop = document.getElementById('quick-volume-popover');
        if (pop) {
            try {
                if (typeof pop.hidePopover === 'function' && (!pop.matches || pop.matches(':popover-open'))) {
                    pop.hidePopover();
                }
            } catch (_) {}
            pop.classList.add('hidden');
            pop.classList.remove('is-open', ':popover-open');
        }
        clearTimeout(popoverDismissTimer);
        setConfigBtnExpanded(false);
    }

    function toggleQuickVolumePopover(anchorEl = null) {
        const pop = document.getElementById('quick-volume-popover');
        if (!pop) return;
        const isOpen = (typeof pop.matches === 'function' && pop.matches(':popover-open')) || !pop.classList.contains('hidden');
        if (isOpen) {
            hideQuickVolumePopover();
        } else {
            if (audio) audio.unlock();
            syncAudioUI();
            showQuickVolumePopover(anchorEl);
        }
    }

    // Attach Fast-Tap to #btn-sound (Top Right Bar: Instant Global Mute Toggle)
    const btnSound = document.getElementById('btn-sound');
    if (btnSound) {
        bindFastTap(btnSound, (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            if (audio) {
                audio.unlock();
                const isMuted = audio.toggleMute();
                if (!isMuted && typeof audio.playMenuSelect === 'function') {
                    audio.playMenuSelect();
                }
                syncAudioUI();
            }
        });
    }

    const _hasNativeCmd = typeof HTMLButtonElement !== 'undefined' && ('commandForElement' in HTMLButtonElement.prototype);
    AUDIO_CFG_BTN_IDS.forEach((cfgId) => {
        const el = document.getElementById(cfgId);
        if (el) {
            el.setAttribute('aria-expanded', 'false');
            if (cfgId !== 'btn-top-music' && (!_hasNativeCmd || !el.hasAttribute('commandfor'))) {
                bindFastTap(el, (e) => {
                    if (e && e.stopPropagation) e.stopPropagation();
                    toggleQuickVolumePopover(el);
                });
            }
        }
    });

    const btnTermMute = document.getElementById('btn-term-audio-mute');
    if (btnTermMute) {
        bindFastTap(btnTermMute, (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            if (audio) {
                audio.unlock();
                audio.toggleMute();
                syncAudioUI();
            }
        });
    }

    // Desktop volume slider input listener
    const volSlider = document.getElementById('volume-slider');
    if (volSlider) {
        volSlider.addEventListener('input', (e) => {
            e.stopPropagation();
            if (audio) {
                audio.unlock();
                const val = parseInt(volSlider.value, 10) / 100;
                audio.setMasterVolume(val);
                if (audio.isMuted() && val > 0) audio.setMute(false);
                syncAudioUI();
            }
        });
        volSlider.addEventListener('change', (e) => {
            e.stopPropagation();
            if (audio && !audio.isMuted() && typeof audio.playMenuNav === 'function') {
                audio.playMenuNav();
            }
        });
        volSlider.addEventListener('click', (e) => e.stopPropagation());
    }

    // Global Persistent Audio Bar Controls (#global-audio-bar — Splash, Main Menu, Modals, Death Screen)
    const globalAudioBar = document.getElementById('global-audio-bar');
    if (globalAudioBar) {
        ['click', 'pointerdown', 'mousedown', 'touchstart'].forEach((evt) => {
            globalAudioBar.addEventListener(evt, (e) => e.stopPropagation());
        });
    }
    const btnGlobalSound = document.getElementById('btn-global-sound');
    if (btnGlobalSound) {
        btnGlobalSound.addEventListener('click', (e) => {
            e.stopPropagation();
            if (audio) {
                audio.unlock(true);
                const isMuted = audio.toggleMute();
                if (!isMuted) {
                    if (typeof audio._ensureThemePlayback === 'function') audio._ensureThemePlayback();
                    if (typeof audio.playMenuSelect === 'function') audio.playMenuSelect();
                }
                syncAudioUI();
            }
        });
    }
    const globalVolSlider = document.getElementById('global-volume-slider');
    if (globalVolSlider) {
        globalVolSlider.addEventListener('input', (e) => {
            e.stopPropagation();
            if (audio) {
                audio.unlock(true);
                const val = parseInt(globalVolSlider.value, 10) / 100;
                audio.setMasterVolume(val);
                if (audio.isMuted() && val > 0) audio.setMute(false);
                if (!audio.isMuted() && typeof audio._ensureThemePlayback === 'function') {
                    audio._ensureThemePlayback();
                }
                syncAudioUI();
            }
        });
        globalVolSlider.addEventListener('change', (e) => {
            e.stopPropagation();
            if (audio && !audio.isMuted() && typeof audio.playMenuNav === 'function') {
                audio.playMenuNav();
            }
        });
    }
    const btnGlobalMusic = document.getElementById('btn-global-music');
    if (btnGlobalMusic) {
        btnGlobalMusic.addEventListener('click', (e) => {
            e.stopPropagation();
            if (audio && typeof audio.toggleMusicMute === 'function') {
                audio.unlock(true);
                const isMusicMuted = audio.toggleMusicMute();
                if (!isMusicMuted) {
                    if (audio.isMuted()) audio.setMute(false);
                    if (typeof audio._ensureThemePlayback === 'function') audio._ensureThemePlayback();
                }
                syncAudioUI();
            }
        });
    }
    const globalMusicSlider = document.getElementById('global-music-slider');
    if (globalMusicSlider) {
        globalMusicSlider.addEventListener('input', (e) => {
            e.stopPropagation();
            if (audio && typeof audio.setMusicVolume === 'function') {
                audio.unlock(true);
                const val = parseInt(globalMusicSlider.value, 10) / 100;
                audio.setMusicVolume(val);
                if (val > 0 && audio.isMuted()) audio.setMute(false);
                if (val > 0 && typeof audio._ensureThemePlayback === 'function') {
                    audio._ensureThemePlayback();
                }
                syncAudioUI();
            }
        });
    }
    const btnTopMusic = document.getElementById('btn-top-music');
    if (btnTopMusic) {
        bindFastTap(btnTopMusic, () => {
            if (audio) {
                audio.unlock(true);
                if (typeof audio.isMusicMuted === 'function' && audio.isMusicMuted()) {
                    audio.setMusicMute(false);
                }
                if (audio.isMuted && audio.isMuted()) {
                    audio.setMute(false);
                }
                if (typeof audio._ensureThemePlayback === 'function') {
                    audio._ensureThemePlayback();
                }
                const pop = document.getElementById('quick-volume-popover');
                const isOpen = pop && ((typeof pop.matches === 'function' && pop.matches(':popover-open')) || !pop.classList.contains('hidden'));
                if (isOpen) {
                    hideQuickVolumePopover();
                } else {
                    syncAudioUI();
                    showQuickVolumePopover(btnTopMusic);
                }
            }
        });
    }

    // Quick Volume Popover Controls Wiring
    // # ROOT-CAUSE: Remove the mouseleave -> showQuickVolumePopover() listener that re-opened the popover immediately upon clicking ✕, and allow Escape or outside click/tap to close #quick-volume-popover deterministically.
    const quickVolPop = document.getElementById('quick-volume-popover');
    if (quickVolPop) {
        ['click', 'pointerdown', 'mousedown'].forEach((evt) => {
            quickVolPop.addEventListener(evt, (e) => e.stopPropagation());
        });
        quickVolPop.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        document.addEventListener('pointerdown', (e) => {
            if ((!quickVolPop.matches || !quickVolPop.matches(':popover-open')) && quickVolPop.classList.contains('hidden')) return;
            if (e.target && e.target.closest('#quick-volume-popover, #btn-sound-config, #btn-global-audio-config, #btn-term-audio-config, #btn-menu-audio-settings, #btn-sanctum-audio-config, #btn-pause-audio-mixer, #btn-top-music')) return;
            hideQuickVolumePopover();
        });
    }

    const btnPopoverClose = document.getElementById('btn-popover-close');
    if (btnPopoverClose && (!_hasNativeCmd || !btnPopoverClose.hasAttribute('commandfor'))) {
        bindFastTap(btnPopoverClose, (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            hideQuickVolumePopover();
        });
    }

    const btnPopoverMute = document.getElementById('btn-popover-mute');
    if (btnPopoverMute) {
        bindFastTap(btnPopoverMute, () => {
            if (audio) {
                audio.unlock();
                const isMuted = audio.toggleMute();
                if (!isMuted && typeof audio.playMenuSelect === 'function') {
                    audio.playMenuSelect();
                }
                syncAudioUI();
            }
        });
    }

    const btnPopoverMusicMute = document.getElementById('btn-popover-music-mute');
    if (btnPopoverMusicMute) {
        bindFastTap(btnPopoverMusicMute, () => {
            if (audio && typeof audio.toggleMusicMute === 'function') {
                audio.unlock(true);
                const isMusicMuted = audio.toggleMusicMute();
                if (!isMusicMuted && audio.isMuted()) audio.setMute(false);
                syncAudioUI();
            }
        });
    }

    function bindPopoverSlider(id, onChange, onNavSound = false) {
        const slider = document.getElementById(id);
        if (!slider) return;
        const handler = (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            onChange(parseInt(slider.value, 10) / 100);
            syncAudioUI();
        };
        slider.addEventListener('input', handler);
        slider.addEventListener('change', (e) => {
            handler(e);
            if (onNavSound && audio && !audio.isMuted() && typeof audio.playMenuNav === 'function') audio.playMenuNav();
        });
        slider.addEventListener('click', (e) => e.stopPropagation());
        slider.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }
    bindPopoverSlider('popover-volume-slider', (val) => {
        if (audio) { audio.unlock(); audio.setMasterVolume(val); if (audio.isMuted() && val > 0) audio.setMute(false); }
    }, true);
    bindPopoverSlider('popover-music-slider', (val) => {
        if (audio && typeof audio.setMusicVolume === 'function') {
            audio.unlock(true);
            audio.setMusicVolume(val);
            if (val > 0 && audio.isMuted()) audio.setMute(false);
        }
    });
    bindPopoverSlider('popover-voice-slider', (val) => {
        const chronAudio = window.chronicleManager && window.chronicleManager.audio;
        if (val > 0) {
            try { localStorage.setItem('angband_chronicle_muted', 'false'); } catch (_) {}
            if (chronAudio && typeof chronAudio.setMuted === 'function') chronAudio.setMuted(false);
            if (window.chronicleManager && typeof window.chronicleManager.syncAudioButton === 'function') window.chronicleManager.syncAudioButton();
        } else {
            try { localStorage.setItem('angband_chronicle_muted', 'true'); } catch (_) {}
            if (chronAudio && typeof chronAudio.setMuted === 'function') chronAudio.setMuted(true);
        }
        if (chronAudio && typeof chronAudio.setVoiceVolume === 'function') chronAudio.setVoiceVolume(val);
        else try { localStorage.setItem('angband3d_tome_voice_volume', val.toString()); } catch (_) {}
    });
    bindPopoverSlider('popover-sfx-slider', (val) => {
        if (audio) { audio.unlock(); audio.setSfxVolume(val); }
    }, true);
    bindPopoverSlider('popover-reverb-slider', (val) => {
        if (audio && typeof audio.setReverbLevel === 'function') audio.setReverbLevel(val);
        else try { localStorage.setItem('angband3d_reverb_level', val.toString()); } catch (_) {}
        const chronAudio = window.chronicleManager && window.chronicleManager.audio;
        if (chronAudio && typeof chronAudio.setReverbVolume === 'function') chronAudio.setReverbVolume(val * 0.35);
        else try { localStorage.setItem('angband_chronicle_reverb', (val * 0.35).toString()); } catch (_) {}
    });

    // Preset volume buttons ([Mute], [25%], [50%], [75%], [100%])
    const presetBtns = document.querySelectorAll('.vol-preset-btn');
    presetBtns.forEach(btn => {
        bindFastTap(btn, () => {
            const volPct = parseInt(btn.dataset.vol, 10);
            if (audio) {
                audio.unlock();
                if (volPct === 0) {
                    audio.setMute(true);
                } else {
                    audio.setMasterVolume(volPct / 100);
                    audio.setMute(false);
                    if (typeof audio.playMenuSelect === 'function') {
                        audio.playMenuSelect();
                    }
                }
                syncAudioUI();
            }
        });
    });

    // # ROOT-CAUSE: Include #btn-global-audio-config and #btn-term-audio-config in outside-click dismissal exclusion and wire #btn-load-close-x, #btn-pause-close-x, and backdrop click-outside on #load-modal and #pause-modal.
    window.addEventListener('click', (e) => {
        if (!e.target.closest('#sound-control-group, #quick-volume-popover, #btn-sound, #btn-top-music, #btn-sound-config, #btn-global-audio-config, #btn-term-audio-config, #btn-menu-audio-settings, #btn-sanctum-audio-config, #btn-pause-audio-mixer')) {
            hideQuickVolumePopover();
        }
    });
    window.addEventListener('touchstart', (e) => {
        if (!e.target.closest('#sound-control-group, #quick-volume-popover, #btn-sound, #btn-top-music, #btn-sound-config, #btn-global-audio-config, #btn-term-audio-config, #btn-menu-audio-settings, #btn-sanctum-audio-config, #btn-pause-audio-mixer')) {
            hideQuickVolumePopover();
        }
    }, { passive: true });
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && quickVolPop && ((typeof quickVolPop.matches === 'function' && quickVolPop.matches(':popover-open')) || !quickVolPop.classList.contains('hidden'))) {
            hideQuickVolumePopover();
        }
    });

    // Pause Menu Mute Button & Volume Slider
    const btnPauseMute = document.getElementById('btn-pause-mute');
    if (btnPauseMute) {
        bindFastTap(btnPauseMute, () => {
            if (audio) {
                audio.unlock();
                const isMuted = audio.toggleMute();
                if (!isMuted && typeof audio.playMenuSelect === 'function') {
                    audio.playMenuSelect();
                }
                syncAudioUI();
            }
        });
    }

    const pauseVolSlider = document.getElementById('pause-volume-slider');
    if (pauseVolSlider) {
        pauseVolSlider.addEventListener('input', (e) => {
            e.stopPropagation();
            if (audio) {
                audio.unlock();
                const val = parseInt(pauseVolSlider.value, 10) / 100;
                audio.setMasterVolume(val);
                if (audio.isMuted() && val > 0) audio.setMute(false);
                syncAudioUI();
            }
        });
        pauseVolSlider.addEventListener('change', (e) => {
            e.stopPropagation();
            if (audio && !audio.isMuted() && typeof audio.playMenuNav === 'function') {
                audio.playMenuNav();
            }
        });
        pauseVolSlider.addEventListener('click', (e) => e.stopPropagation());
    }

    const btnPauseMusicMute = document.getElementById('btn-pause-music-mute');
    if (btnPauseMusicMute) {
        bindFastTap(btnPauseMusicMute, () => {
            if (audio && typeof audio.toggleMusicMute === 'function') {
                audio.unlock(true);
                const isMusicMuted = audio.toggleMusicMute();
                if (!isMusicMuted && audio.isMuted()) audio.setMute(false);
                syncAudioUI();
            }
        });
    }

    const pauseMusicSlider = document.getElementById('pause-music-slider');
    if (pauseMusicSlider) {
        pauseMusicSlider.addEventListener('input', (e) => {
            e.stopPropagation();
            if (audio && typeof audio.setMusicVolume === 'function') {
                audio.unlock(true);
                const val = parseInt(pauseMusicSlider.value, 10) / 100;
                audio.setMusicVolume(val);
                if (val > 0 && audio.isMuted()) audio.setMute(false);
                syncAudioUI();
            }
        });
        pauseMusicSlider.addEventListener('click', (e) => e.stopPropagation());
    }

    syncAudioUI();

    if (splashOverlay) {
        splashOverlay.addEventListener('click', (e) => {
            // Clicking buttons, shortcut actions, links, or badges advances via their own dedicated handler
            if (e.target.closest('button') || e.target.closest('.splash-shortcut-btn') || e.target.closest('.splash-realm-badge-btn') || e.target.closest('a')) return;
            enterFromSplash();
        });
    }

    const btnMenu = document.getElementById('btn-menu');
    if (btnMenu) {
        btnMenu.addEventListener('click', () => {
            if (appState === 'game') {
                showPauseMenu();
            } else {
                returnToMainMenu();
            }
        });
    }

    menuOptionBtns.forEach((btn, idx) => {
        bindFastTap(btn, () => {
            selectedMenuIndex = idx;
            updateMenuSelectionUI();
            const actionIdx = btn.dataset.index !== undefined ? Number(btn.dataset.index) : idx;
            activateMenuItem(actionIdx);
        });
        btn.addEventListener('mouseenter', () => {
            selectedMenuIndex = idx;
            updateMenuSelectionUI();
        });
    });

    pauseOptionBtns.forEach((btn, idx) => {
        bindFastTap(btn, () => {
            selectedPauseIndex = idx;
            updatePauseMenuSelectionUI();
            activatePauseMenuItem();
        });
        btn.addEventListener('mouseenter', () => {
            selectedPauseIndex = idx;
            updatePauseMenuSelectionUI();
        });
    });

    // # ROOT-CAUSE: Wire #btn-load-close-x, #btn-pause-close-x, and backdrop click-outside dismissal on #load-modal and #pause-modal.
    if (btnLoadBack) {
        btnLoadBack.addEventListener('click', () => hideLoadMenu());
    }
    const btnLoadCloseX = document.getElementById('btn-load-close-x');
    if (btnLoadCloseX) {
        btnLoadCloseX.addEventListener('click', () => hideLoadMenu());
    }
    if (loadModal) {
        loadModal.addEventListener('click', (e) => {
            if (e.target === loadModal) hideLoadMenu();
        });
    }
    const btnPauseCloseX = document.getElementById('btn-pause-close-x');
    if (btnPauseCloseX) {
        btnPauseCloseX.addEventListener('click', () => resumeGame());
    }
    if (pauseModal) {
        pauseModal.addEventListener('click', (e) => {
            if (e.target === pauseModal) resumeGame();
        });
    }

    const btnSaveUpload = document.getElementById('btn-save-upload');
    const fileSaveUpload = document.getElementById('file-save-upload');
    if (btnSaveUpload && fileSaveUpload) {
        btnSaveUpload.addEventListener('click', () => {
            fileSaveUpload.click();
        });
        fileSaveUpload.addEventListener('change', (e) => {
            if (e.target.files && e.target.files.length > 0) {
                uploadSave(e.target.files[0]);
                fileSaveUpload.value = '';
            }
        });
    }

    if (loadModal) {
        const loadCard = loadModal.querySelector('.load-card');
        loadModal.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (loadCard) loadCard.classList.add('drag-over');
        });
        loadModal.addEventListener('dragleave', (e) => {
            if (e.target === loadModal && loadCard) {
                loadCard.classList.remove('drag-over');
            }
        });
        loadModal.addEventListener('drop', (e) => {
            e.preventDefault();
            if (loadCard) loadCard.classList.remove('drag-over');
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                uploadSave(e.dataTransfer.files[0]);
            }
        });
    }

    // Guide Modal & Controls Toolbar Listeners
    const btnControls = document.getElementById('btn-controls');
    if (btnControls) {
        btnControls.addEventListener('click', () => {
            showGuide(1, appState === 'game' ? 'game' : null);
        });
    }

    const btnGuideHud = document.getElementById('btn-guide-hud');
    if (btnGuideHud) {
        btnGuideHud.addEventListener('click', () => {
            showGuide(1, 'game');
        });
    }

    const btnGuideClose = document.getElementById('btn-guide-close');
    if (btnGuideClose) {
        btnGuideClose.addEventListener('click', () => hideGuide());
    }

    const btnGuideBack = document.getElementById('btn-guide-back');
    if (btnGuideBack) {
        btnGuideBack.addEventListener('click', () => hideGuide());
    }

    guideTabs.forEach((tab, idx) => {
        tab.addEventListener('click', () => switchGuideTab(idx));
    });

    // PWA Standalone App Installation
    let deferredInstallPrompt = null;
    const pwaModal = document.getElementById('pwa-modal');
    const pwaStatusText = document.getElementById('pwa-status-text');
    const btnPwaInstallAction = document.getElementById('btn-pwa-install-action');
    const btnPwaClose = document.getElementById('btn-pwa-close');

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        updatePWAInstallUI();
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        updatePWAInstallUI();
    });

    function isPWAStandalone() {
        return window.matchMedia('(display-mode: standalone)').matches ||
               window.navigator.standalone === true ||
               document.referrer.includes('android-app://');
    }

    function updatePWAInstallUI() {
        const isStandalone = isPWAStandalone();
        if (pwaStatusText) {
            if (isStandalone) {
                pwaStatusText.innerHTML = '<span style="color:#4ade80;">✓ Currently running as an installed standalone app.</span>';
            } else if (deferredInstallPrompt) {
                pwaStatusText.innerHTML = '<span style="color:#ffd700;">★ Ready to install! Tap below to install directly.</span>';
            } else {
                pwaStatusText.textContent = 'Ready to install via your browser menu or Home Screen.';
            }
        }
        if (btnPwaInstallAction) {
            btnPwaInstallAction.style.display = (!isStandalone && deferredInstallPrompt) ? 'inline-flex' : 'none';
        }
    }

    let pwaPreviousState = 'mainMenu';

    function showPWAModal(fromState = null) {
        pwaPreviousState = fromState || appState || 'mainMenu';
        appState = 'pwaModal';
        updatePWAInstallUI();
        hideModals(pwaModal);
        if (pwaModal) pwaModal.classList.remove('hidden');
        if (input) input.setTerminalMode(false);
        if (audio) audio.playMenuOpen();
    }

    function hidePWAModal() {
        if (pwaModal) pwaModal.classList.add('hidden');
        if (audio) audio.playMenuNav();
        if (pwaPreviousState === 'splash') {
            showSplash();
        } else if (pwaPreviousState === 'pauseMenu') {
            showPauseMenu();
        } else {
            showMainMenu();
        }
    }

    function installPWA() {
        if (isPWAStandalone()) {
            showPWAModal();
            return;
        }
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            deferredInstallPrompt.userChoice.then((choiceResult) => {
                if (choiceResult.outcome === 'accepted') {
                    deferredInstallPrompt = null;
                    updatePWAInstallUI();
                }
            });
        } else {
            showPWAModal();
        }
    }

    const btnPwaHeaderClose = document.getElementById('btn-pwa-header-close');
    if (btnPwaClose) bindFastTap(btnPwaClose, () => hidePWAModal());
    if (btnPwaHeaderClose) bindFastTap(btnPwaHeaderClose, () => hidePWAModal());
    if (pwaModal) {
        pwaModal.addEventListener('click', (e) => {
            if (e.target === pwaModal) {
                hidePWAModal();
            }
        });
    }
    if (btnPwaInstallAction) {
        bindFastTap(btnPwaInstallAction, () => {
            if (deferredInstallPrompt) {
                deferredInstallPrompt.prompt();
                deferredInstallPrompt.userChoice.then((choice) => {
                    if (choice.outcome === 'accepted') {
                        deferredInstallPrompt = null;
                        hidePWAModal();
                    }
                });
            }
        });
    }

    // =========================================================================
    // Multi-Realm Architecture & Lorekeeper Attunement Handlers (v8.9.3)
    // Note: REALM_DATA, activeRealm, and langMode are declared at top of DOMContentLoaded
    // =========================================================================
    let realmToastTimeout = null;
    function showRealmToast(message) {
        let toast = document.getElementById('realm-toast-banner');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'realm-toast-banner';
            toast.className = 'realm-toast';
            document.body.appendChild(toast);
        }
        toast.innerHTML = `<span style="font-size: 20px;">🌌</span><span>${escapeHtml(message)}</span>`;
        if (appState === 'mainMenu') {
            toast.classList.remove('show');
            return;
        }
        toast.classList.add('show');
        if (realmToastTimeout) clearTimeout(realmToastTimeout);
        realmToastTimeout = setTimeout(() => {
            if (toast) toast.classList.remove('show');
        }, 3200);
    }

    function getActiveRealm() {
        return activeRealm;
    }

    function setActiveRealm(realmKey) {
        if (appState === 'game') {
            const current = REALM_DATA[activeRealm] || REALM_DATA.angband;
            showRealmToast(`Active Realm: ${current.name} • Realm cannot be switched during an active dungeon crawl. Return to Main Menu to switch.`);
            return false;
        }
        if (!REALM_DATA[realmKey]) return false;
        activeRealm = realmKey;
        window.activeRealm = realmKey;
        window.__activeRealm = realmKey;
        window.__langMode = (activeRealm === 'hengband') ? langMode : 'en';
        if (dungeon) dungeon.realm = realmKey;
        try {
            localStorage.setItem('angband3d_active_realm', realmKey);
        } catch (_) {}
        updateRealmUI();
        // Attune living chronicle tradition and lorekeeper voice profile
        lastSpells = [];
        if (window.chronicleManager) {
            try {
                const grounder = window.chronicleManager.grounder || window.ChronicleGrounder;
                const tradition = (grounder && typeof grounder.getTraditionForRealm === 'function')
                    ? grounder.getTraditionForRealm(realmKey)
                    : (realmKey === 'frogcomposband' ? 'amber' : realmKey === 'hengband' ? 'easternmythos' : realmKey === 'silq' ? 'beleriand' : 'westmarch');
                window.chronicleManager.tradition = tradition;
                if (typeof window.chronicleManager.setActiveRealm === 'function') {
                    window.chronicleManager.setActiveRealm(realmKey);
                }
                if (window.chronicleManager.audio && typeof window.chronicleManager.audio.setTradition === 'function') {
                    window.chronicleManager.audio.setTradition(tradition);
                }
                if (window.chronicleManager.audio && typeof window.chronicleManager.audio.setRealm === 'function') {
                    window.chronicleManager.audio.setRealm(realmKey);
                }
                if (typeof window.chronicleManager.updateTraditionBadge === 'function') {
                    window.chronicleManager.updateTraditionBadge();
                }
            } catch (_) {}
        }
        if (window.LocaleSpine && typeof window.LocaleSpine.setMode === 'function') {
            window.LocaleSpine.setMode(window.__langMode, { realm: realmKey, silent: true, persist: false });
        }
        if (audio) {
            if (typeof audio.playMenuSelect === 'function') {
                audio.playMenuSelect();
            } else if (typeof audio.playMenuOpen === 'function') {
                audio.playMenuOpen();
            }
        }
        return true;
    }

    function selectRealm(realmKey, autoClose = false) {
        if (appState === 'game') {
            if (!hasEnteredPlay) {
                switchRealmAndReroll(realmKey);
                return;
            }
            const current = REALM_DATA[activeRealm] || REALM_DATA.angband;
            showRealmToast(`Active Realm: ${current.name} • Realm cannot be switched during an active dungeon crawl.`);
            return;
        }
        if (!REALM_DATA[realmKey]) return;
        setActiveRealm(realmKey);
        if (window.Dungeon3D && typeof window.Dungeon3D.prefetchRealmTextureHttp === 'function') {
            window.Dungeon3D.prefetchRealmTextureHttp(realmKey);
        }
        const prefMode = resolvePreferredEngineMode(realmKey);
        if (engineMode !== prefMode) {
            setEngineMode(prefMode, false);
        }
        if (realmKey === 'hengband') {
            loadHengLang();
        }
        // Invariant: Changing realm immediately invalidates any stale saves and session ID from the previous realm
        latestSave = null;
        loadedSaves = [];
        if (typeof network !== 'undefined' && network) {
            network.sessionId = null;
            network.currentRealm = realmKey;
            try {
                localStorage.removeItem('angband3d_session_id');
                localStorage.removeItem('angband3d_session_save');
                localStorage.setItem('angband3d_session_realm', realmKey);
            } catch (_) {}
        }
        const realm = REALM_DATA[realmKey];
        showRealmToast(`Realm Attuned: ${realm.name} • ${realm.tagline}`);
        if (appState === 'mainMenu' && window.YasdPrimitives && typeof window.YasdPrimitives.runViewTransition === 'function') {
            window.YasdPrimitives.runViewTransition(() => updateRealmUI());
        } else {
            updateRealmUI();
        }
        checkSaves();
        if (autoClose) {
            setTimeout(() => {
                if (appState === 'realmModal') {
                    hideRealmSelector();
                }
            }, 450);
        }
    }

    function cycleRealm(delta = 1) {
        if (appState === 'game' && hasEnteredPlay) return;
        const realms = ['nethack', 'dcss', 'angband', 'brogue', 'rogue', 'silq', 'frogcomposband', 'hengband', 'ryod'];
        const currentIdx = realms.indexOf(activeRealm);
        const nextIdx = (currentIdx + delta + realms.length) % realms.length;
        selectRealm(realms[nextIdx], false);
    }

    // Multilingual Language State for Hengband (langMode is declared at top of DOMContentLoaded)
    function getLanguageMode() {
        return langMode;
    }

    function setLanguageMode(mode, opts = {}) {
        const allowAny = Boolean(opts && opts.allowAnyRealm);
        if (mode !== 'en' && mode !== 'bilingual' && mode !== 'jp') mode = 'en';
        if (activeRealm !== 'hengband' && !allowAny) {
            langMode = 'en';
            window.__langMode = 'en';
            if (window.LocaleSpine && typeof window.LocaleSpine.setMode === 'function') {
                window.LocaleSpine.setMode('en', { realm: activeRealm, silent: true, persist: false });
            }
            return;
        }
        langMode = mode;
        window.__langMode = (activeRealm === 'hengband' || allowAny) ? mode : 'en';
        if (window.LocaleSpine && typeof window.LocaleSpine.setMode === 'function') {
            window.LocaleSpine.setMode(mode, { realm: 'hengband', silent: true, forcePersist: true });
        }
        try {
            localStorage.setItem('angband3d_lang_mode', mode);
            localStorage.setItem('hengband_lang', mode);
        } catch (_) {}
        if (activeRealm !== 'hengband') {
            updateLanguageUI();
            return;
        }
        updateLanguageUI();
        const desc = mode === 'en' ? 'English' : (mode === 'jp' ? '日本語 (JP)' : 'Bilingual (EN + 日本語)');
        showRealmToast(`🌐 Hengband Language: ${desc} [Alt+L]`);
        if (audio && audio.playMenuNav) audio.playMenuNav();

        const reRenderLang = () => {
            const ef = window.__lastFrame || lastFrame || window.__app?.lastFrame;
            if (ef) {
                updateViewMode(ef);
                terminal?.render?.(ef.term || terminal.lastTermData || {});
                hud?.update?.(ef);
                if (promptMirror?.render) {
                    const nt = needsTerminal(ef) || forceTerminal;
                    const sanctumStoreOn = Boolean(!(window.YASD_FLAGS && window.YASD_FLAGS.SANCTUM_UI_V1 === false) && ((window.SanctumMerchant && typeof window.SanctumMerchant.isOpen === 'function' && window.SanctumMerchant.isOpen()) || (window.MerchantOverlay3D && typeof window.MerchantOverlay3D.isStoreFrame === 'function' && window.MerchantOverlay3D.isStoreFrame(ef))));
                    const mm = (!nt && !sanctumStoreOn && currentPhase === 'play' && !(ef._screenModel?.mirror === 'direction')) ? ef._screenModel : null;
                    promptMirror.render(ef, mm, activeRealm, { sendKey: (k) => network?.sendKey(k), onToggleCrt: () => toggleTerminalView() });
                }
                input?.updateContextualControls?.(ef);
                updateTerminalToolbar(ef);
            } else if (terminal?.render && terminal.lastTermData) {
                terminal.render(terminal.lastTermData);
                updateTerminalToolbar();
            }
            dungeon?.refreshMonsterNameplates?.();
            dungeon?.refreshItemCaptions?.();
            if (window.__dungeon && window.__dungeon !== dungeon) {
                window.__dungeon.refreshMonsterNameplates?.();
                window.__dungeon.refreshItemCaptions?.();
            }
        };

        reRenderLang();
        if (mode !== 'jp' && !window.HengTranslate?.isLoaded?.()) {
            loadHengLang().then(() => { window.HengTranslate?.setMode?.(langMode); reRenderLang(); }).catch(() => {});
        }
    }

    function toggleLanguageMode() {
        if (activeRealm !== 'hengband') return;
        const next = langMode === 'en' ? 'bilingual' : (langMode === 'bilingual' ? 'jp' : 'en');
        setLanguageMode(next);
    }

    function updateLanguageUI() {
        const btnLang = document.getElementById('btn-toggle-lang');
        const langLabel = document.getElementById('hud-lang-label');
        const isHengband = activeRealm === 'hengband';
        const effLang = isHengband ? langMode : 'en';
        window.__langMode = effLang;
        if (typeof document !== 'undefined' && document.body && document.body.dataset) {
            document.body.dataset.lang = effLang;
        }
        ['main-menu-hengband-lang-select', 'hengband-lang-select', 'rc-hengband-lang-select', 'yasd-set-heng-lang', 'splash-hengband-lang-select'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && el.value !== langMode) el.value = langMode;
        });
        if (btnLang) {
            btnLang.style.display = isHengband ? 'inline-flex' : 'none';
            btnLang.classList.toggle('lang-kanji', isHengband && langMode === 'jp');
            btnLang.classList.toggle('lang-bilingual', isHengband && langMode === 'bilingual');
            btnLang.title = `Switch Language: Currently ${effLang === 'en' ? 'English' : effLang === 'jp' ? 'Kanji (日本語)' : 'Bilingual'} [Alt+L]`;
        }
        if (langLabel) {
            langLabel.textContent = effLang === 'en' ? 'EN' : (effLang === 'jp' ? '漢 (JP)' : 'EN/漢');
        }
        if (hud && typeof hud.updateLanguageUI === 'function') {
            hud.updateLanguageUI(activeRealm, effLang);
        }
        if (window.HengTranslate && typeof window.HengTranslate.setMode === 'function') {
            window.HengTranslate.setMode(effLang);
        }
        if (window.chronicleManager && typeof window.chronicleManager.updateLanguageUI === 'function') {
            window.chronicleManager.updateLanguageUI();
        }
        // Main Menu / Pause Menu Localization
        const continueLabel = document.getElementById('menu-continue-label');
        const btnContEl = document.getElementById('btn-menu-continue');
        if (continueLabel && !latestSave && (!btnContEl || !btnContEl.classList.contains('has-save'))) {
            if (isHengband && langMode === 'jp') continueLabel.textContent = 'Hengband の冒険データなし';
            else if (isHengband && langMode === 'bilingual') continueLabel.textContent = 'No Saved Hero in Hengband (記録なし)';
            else continueLabel.textContent = 'Continue Adventure';
        }
        const loadLabel = document.querySelector('#btn-menu-load .menu-label');
        if (loadLabel) {
            if (isHengband && langMode === 'jp') loadLabel.textContent = 'セーブデータを読込...';
            else if (isHengband && langMode === 'bilingual') loadLabel.textContent = 'Load / Manage Saves (記録読込)...';
            else loadLabel.textContent = 'Load / Manage Saved Characters (.sav)';
        }
        const randLabel = document.querySelector('#btn-menu-random .menu-label');
        if (randLabel) {
            if (activeRealm === 'ryod') randLabel.textContent = '⚡ Quick Roll & Play RYOD';
            else if (isHengband && langMode === 'jp') randLabel.textContent = 'クイックスタート (ランダム英雄)';
            else if (isHengband && langMode === 'bilingual') randLabel.textContent = 'Quick Start (即時開始)';
            else randLabel.textContent = 'Quick Start (Random Hero)';
        }
        const randDesc = document.querySelector('#btn-menu-random .menu-desc');
        if (randDesc) {
            randDesc.textContent = activeRealm === 'ryod' ? 'Roll all 6 dice & review build before play' : 'Roll random build & review before embarking';
        }
        const custLabel = document.querySelector('#btn-menu-custom .menu-label');
        if (custLabel) {
            if (activeRealm === 'ryod') custLabel.textContent = '🎲 Roll Your Own Dungeon Forge';
            else if (isHengband && langMode === 'jp') custLabel.textContent = 'キャラクター作成 (詳細)';
            else if (isHengband && langMode === 'bilingual') custLabel.textContent = 'Custom Hero (英雄作成)';
            else custLabel.textContent = 'Custom Hero (Character Wizard)';
        }
        const custDesc = document.getElementById('menu-custom-desc');
        if (custDesc) {
            custDesc.textContent = activeRealm === 'ryod' ? 'Roll or pick Biome, Foes, Plot, Avatar & Rules' : 'Choose race, class & stats';
        }
        const pauseRandLabel = document.querySelector('#btn-pause-random .menu-label');
        if (pauseRandLabel) {
            pauseRandLabel.textContent = activeRealm === 'ryod' ? '⚡ Quick Reroll RYOD Dungeon' : 'Start Over (Random Hero)';
        }
        const pauseCustLabel = document.querySelector('#btn-pause-custom .menu-label');
        if (pauseCustLabel) {
            pauseCustLabel.textContent = activeRealm === 'ryod' ? '🎲 Open RYOD Tabletop Forge...' : 'Start Over (Custom Hero)';
        }
    }

    function updateRealmUI() {
        if (typeof document !== 'undefined' && document.body) {
            document.body.dataset.realm = activeRealm || 'angband';
            if (window.RealmCartridge && typeof window.RealmCartridge.applyThemeTokens === 'function') {
                window.RealmCartridge.applyThemeTokens(activeRealm || 'angband', document);
            }
        }
        updateLanguageUI();
        const realm = REALM_DATA[activeRealm] || REALM_DATA.angband;
        const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
        // 1. Splash Screen UI Synchronization
        setTxt('splash-active-realm-name', realm.name);
        setTxt('splash-cta-realm-name', realm.name);
        setTxt('splash-lore-title', `${realm.name}:`);
        setTxt('splash-lore-desc', realm.desc || realm.tagline);
        document.querySelectorAll('.splash-realm-card').forEach((card) => {
            const isMatch = card.dataset.realm === activeRealm;
            card.classList.toggle('active', isMatch);
            card.setAttribute('aria-selected', isMatch ? 'true' : 'false');
            const badge = card.querySelector('.splash-realm-badge');
            if (badge) badge.style.display = isMatch ? 'block' : 'none';
        });
        const splashLangSelect = document.getElementById('splash-hengband-lang-select');
        if (splashLangSelect) {
            try { const storedLang = langMode || localStorage.getItem('angband3d_lang_mode') || localStorage.getItem('hengband_lang') || 'en'; splashLangSelect.value = storedLang; } catch (_) {}
        }
        // 2. Main Menu UI Synchronization
        setTxt('menu-active-realm-name', realm.name);
        setTxt('main-menu-realm-tagline', realm.tagline);
        setTxt('menu-active-realm-desc', realm.desc || realm.tagline);
        const menuSpecsEl = document.getElementById('menu-realm-specs');
        if (menuSpecsEl) {
            const REALM_SPECS = {
                angband: ['Native C 4.2.6', '100 Depths', 'Quiver & Ignored Gear'],
                silq: ['Native C 1.5.0', '20 Floors • Stealth', 'Woven Songs & Smithing'],
                frogcomposband: ['Native C 7.1.1', 'Overworld + 18 Dungeons', 'Monster Kin & Wilds'],
                hengband: ['Native C++ 3.0.1', 'EN / Bilingual / JP', 'Bushido Kata & Ninja'],
                nethack: ['0ms Cartridge', 'Mines • Sokoban • Astral', 'Beatitude & Wishes'],
                dcss: ['0ms Cartridge', '27 Species • Runes', 'Altars & Invocations'],
                brogue: ['0ms Cartridge', '26 Floors • Classless', 'Enchantment & Allies'],
                rogue: ['0ms Cartridge', '26 Floors • 1980 Classic', 'Food Clock & Amulet'],
                ryod: ['6-Die Forge 3.0', '10-30 Custom Floors', 'Biomes, Beasts & Twists']
            };
            const chips = REALM_SPECS[activeRealm] || REALM_SPECS.angband;
            menuSpecsEl.textContent = '';
            for (const label of chips) {
                const sp = document.createElement('span');
                sp.className = 'menu-spec-chip';
                sp.textContent = label;
                menuSpecsEl.appendChild(sp);
            }
        }
        const menuHeroArt = document.getElementById('menu-realm-hero-art');
        if (menuHeroArt) {
            const artPath = `/assets/realms/${encodeURIComponent(activeRealm || 'angband')}.webp`;
            if (!menuHeroArt.getAttribute('src') || !menuHeroArt.getAttribute('src').endsWith(`${activeRealm || 'angband'}.webp`)) {
                menuHeroArt.src = artPath;
            }
            const realmArtFocus = {
                angband: 'center 24%', frogcomposband: 'center 32%', hengband: 'center 28%',
                silq: 'center 26%', nethack: 'center 30%', dcss: 'center 26%',
                brogue: 'center 35%', rogue: 'center center', ryod: 'center 28%'
            };
            menuHeroArt.style.objectFit = realm.artFit || 'cover';
            menuHeroArt.style.objectPosition = realm.artPos || realmArtFocus[activeRealm] || 'center 28%';
            menuHeroArt.alt = `${realm.name} Artwork`;
        }
        const menuRealmSelect = document.getElementById('main-menu-realm-select');
        if (menuRealmSelect && menuRealmSelect.value !== activeRealm) {
            menuRealmSelect.value = activeRealm;
        }
        const menuLangWrap = document.getElementById('main-menu-hengband-lang-wrap');
        if (menuLangWrap) {
            menuLangWrap.classList.toggle('hidden', activeRealm !== 'hengband');
            menuLangWrap.style.display = (activeRealm === 'hengband') ? 'inline-flex' : 'none';
        }
        const menuLangSelect = document.getElementById('main-menu-hengband-lang-select');
        if (menuLangSelect) {
            try { menuLangSelect.value = langMode || localStorage.getItem('angband3d_lang_mode') || 'en'; } catch (_) {}
        }
        document.querySelectorAll('.realm-pill-btn[data-switch-realm]').forEach((pill) => {
            const isPillMatch = pill.dataset.switchRealm === activeRealm;
            pill.classList.toggle('active', isPillMatch);
            pill.setAttribute('aria-selected', isPillMatch ? 'true' : 'false');
        });
        // 3. Modals & HUD Synchronization
        setTxt('load-active-realm-name', realm.name);
        setTxt('hud-realm-label', realm.name);
        const btnHud = document.getElementById('btn-hud-realm');
        if (btnHud) btnHud.title = `Active Realm: ${realm.name} (Click for Realm Quest Dossier).`;
        setTxt('realm-modal-active-title', realm.name);
        setTxt('realm-modal-active-voice', realm.voiceAccent);
        const btnReturn = document.getElementById('btn-realm-modal-return');
        if (btnReturn) btnReturn.innerHTML = `[Esc / Enter] Return with <strong>${escapeHtml(realm.name)}</strong> Attuned`;
        document.querySelectorAll('.realm-card').forEach((card) => {
            const isMatch = card.dataset.realm === activeRealm;
            card.classList.toggle('active', isMatch);
            const badge = card.querySelector('.realm-card-badge');
            if (badge) badge.style.display = isMatch ? 'block' : 'none';
            const btn = card.querySelector('.btn-realm-select');
            if (btn) {
                btn.className = isMatch ? 'btn-realm-select btn-gold' : 'btn-realm-select btn-gold-outline';
                if (card.dataset.realm === 'ryod') {
                    btn.textContent = isMatch ? '🎲 Open RYOD Forge (Active)' : '🎲 Open RYOD Forge';
                } else {
                    btn.textContent = isMatch ? '✓ Active Realm (Selected)' : 'Switch to Realm';
                }
            }
        });
        const langSelect = document.getElementById('hengband-lang-select');
        if (langSelect) {
            try { const storedLang = langMode || localStorage.getItem('angband3d_lang_mode') || localStorage.getItem('hengband_lang') || 'en'; langSelect.value = storedLang; } catch (_) {}
            if (!langSelect._langBound) {
                langSelect._langBound = true;
                langSelect.addEventListener('change', (e) => {
                    if (e.target && e.target.value) setLanguageMode(e.target.value, { allowAnyRealm: true });
                });
            }
        }
        // 4. Action Bar Synchronization (Variant actions & bilingual labels via RealmKeys)
        if (typeof RealmKeys !== 'undefined') {
            if (typeof RealmKeys.setActiveRealm === 'function') RealmKeys.setActiveRealm(activeRealm);
            if (typeof RealmKeys.applyLabels === 'function') RealmKeys.applyLabels(document, activeRealm, langMode);
        }
        // 5. Per-Realm Survival Guide & Chronicle Quick-Topic Chips Synchronization
        if (guideModal && !guideModal.classList.contains('hidden')) {
            renderRealmSurvivalGuide(activeRealm);
        }
        const chipsContainer = document.querySelector('.chronicle-quick-topics');
        if (chipsContainer && REALM_CHRONICLE_CHIPS) {
            const chips = REALM_CHRONICLE_CHIPS[activeRealm] || REALM_CHRONICLE_CHIPS.angband || [];
            chipsContainer.innerHTML = chips.map((c) =>
                `<button type="button" class="chronicle-chip chronicle-topic-chip" data-query="${escapeHtml(c.query)}">${escapeHtml(c.label)}</button>`
            ).join('');
            // Clicks handled by single delegated listener in ChronicleManager (avoids double submit)
        }
    }

    function showRealmSelector(fromState = 'mainMenu') {
        if (fromState === 'game' || appState === 'game') {
            if (activeRealm === 'ryod' && window.__activeRyodBlueprint) {
                const bp = window.__activeRyodBlueprint;
                showRealmToast(`🎲 RYOD Dossier: ${bp.title || 'Custom Forged Realm'} • Goal: ${bp.goalItemName || 'Sovereign Relic'} vs ${bp.nemesisName || 'Nemesis'} (Floor ${bp.goalDepth || 15}) • Mutator: ${bp.mutatorName || 'Standard'}`);
                return;
            }
            const realm = REALM_DATA[activeRealm] || REALM_DATA.angband;
            showRealmToast(`Active Realm: ${realm.name} • ${realm.tagline} (Return to Main Menu to switch realms).`);
            return;
        }
        realmPreviousState = fromState;
        appState = 'realmModal';
        updateRealmUI();
        hideModals(realmModal);
        if (fromState === 'mainMenu' && mainMenuOverlay) {
            mainMenuOverlay.classList.remove('hidden');
        }
        if (window.RealmCarousel && typeof window.RealmCarousel.open === 'function') {
            window.RealmCarousel.open(fromState === 'splash' ? 'splash' : 'menu', activeRealm);
        } else if (realmModal) {
            realmModal.classList.remove('hidden');
        }
        if (audio) audio.playMenuOpen();
        renderMenuBackdropDiorama();
    }

    function hideRealmSelector() {
        if (realmModal) realmModal.classList.add('hidden');
        if (audio) audio.playMenuNav();
        if (realmPreviousState === 'loadMenu') {
            showLoadMenu(false);
        } else {
            showMainMenu();
        }
    }

    function setupRealmModalEvents() {
        if (window.LocaleSpine && typeof window.LocaleSpine.onChange === 'function') {
            window.LocaleSpine.onChange((modeOrObj) => {
                const mode = typeof modeOrObj === 'string' ? modeOrObj : (modeOrObj && modeOrObj.mode);
                if (activeRealm === 'hengband' && mode && mode !== langMode) {
                    setLanguageMode(mode);
                }
            });
        }
        if (window.RealmCarousel && typeof window.RealmCarousel.mount === 'function') {
            window.RealmCarousel.mount({
                onSelectRealm: (realmKey) => {
                    selectRealm(realmKey, false);
                    showMainMenu();
                },
                onResumeHero: (cand) => {
                    const rk = (cand && cand.realm) || activeRealm || 'angband';
                    if (rk !== activeRealm) selectRealm(rk, false);
                    startGame({
                        charName: (cand && (cand.characterName || cand.name)) || 'Adventurer',
                        saveFile: (cand && (cand.filename || cand.name)) || null,
                        realm: rk,
                        isNew: false,
                        autoBirth: false
                    });
                }
            });
            return;
        }
        const btnClose = document.getElementById('btn-realm-modal-close');
        const btnReturn = document.getElementById('btn-realm-modal-return');
        if (btnClose) bindFastTap(btnClose, () => hideRealmSelector());
        if (btnReturn) bindFastTap(btnReturn, () => hideRealmSelector());
        if (realmModal) {
            realmModal.addEventListener('click', (e) => {
                if (e.target === realmModal) hideRealmSelector();
            });
        }
    }

    // =========================================================================
    // Roguelike Command Reference & Palette Registry (Card WS42.4B, §6.8 #4)
    // Delegated 100% to CommandPalette (server/public/js/command-palette.js)
    // =========================================================================
    function getRealmCommandRegistry(realmKey, lang) {
        if (typeof CommandPalette !== 'undefined' && typeof CommandPalette.listForRealm === 'function') {
            return CommandPalette.listForRealm(realmKey, lang);
        }
        return [];
    }

    const getCommandPaletteCommands = getRealmCommandRegistry;

    function renderCommandPalette() {
        if (typeof CommandPalette !== 'undefined' && typeof CommandPalette.render === 'function') {
            CommandPalette.render();
        }
    }

    function executePaletteCommand(cmd) {
        if (typeof CommandPalette !== 'undefined' && typeof CommandPalette.execute === 'function') {
            CommandPalette.execute(cmd);
        }
    }

    function showCommandPalette(fromState = 'game') {
        if (typeof CommandPalette !== 'undefined' && typeof CommandPalette.show === 'function') {
            CommandPalette.show(fromState);
        }
    }

    function hideCommandPalette() {
        if (typeof CommandPalette !== 'undefined' && typeof CommandPalette.hide === 'function') {
            CommandPalette.hide();
        }
    }

    function setupCommandPaletteEvents() {
        if (typeof CommandPalette !== 'undefined' && typeof CommandPalette.setupEvents === 'function') {
            CommandPalette.setupEvents();
        }
    }

    // Gameplay Demo & Commercial Showcase Modal Handlers
    let demoPreviousState = 'mainMenu';

    function showDemoModal(fromState = null) {
        return;
    }

    function hideDemoModal() {
        if (window.demoPlayer && typeof window.demoPlayer.close === 'function') {
            window.demoPlayer.close();
        } else if (demoModal) {
            demoModal.classList.add('hidden');
        }
        if (audio) audio.playMenuNav();
        if (demoPreviousState === 'splash') {
            showSplash();
        } else if (demoPreviousState === 'pauseMenu') {
            showPauseMenu();
        } else {
            showMainMenu();
        }
    }

    // Expose full coordinator interface to window.__app for input controller
    Object.assign(window.__app, {
        getAppState: () => appState,
        setAppState: (s) => { appState = s; },
        enterFromSplash,
        showSplash,
        showMainMenu,
        showDemoModal,
        hideDemoModal,
        showLoadMenu,
        hideLoadMenu,
        showPWAModal,
        hidePWAModal,
        installPWA,
        navigateLoadList,
        loadSelectedSave,
        deleteSelectedSave,
        downloadSave,
        downloadSelectedSave,
        uploadSave,
        triggerSaveUpload,
        downloadCurrentSave,
        showPauseMenu,
        resumeGame,
        navigatePauseMenu,
        selectPauseMenuItem,
        activatePauseMenuItem,
        showGuide,
        hideGuide,
        hideQuickVolumePopover,
        switchGuideTab,
        cycleGuideTab,
        isGuideOpen: () => appState === 'guide' || (guideModal && !guideModal.classList.contains('hidden')),
        startNewRandomHero,
        startNewCustomHero,
        startCustomHeroCreation,
        startGame,
        rerollHero,
        reloadLastSave,
        returnToMainMenu,
        navigateMenu,
        selectMenuItem,
        activateMenuItem
    });

    function updateTerminalChoices(frame) {
        // Native Angband 80x24 terminal zoom & cursor navigation replaced artificial choice chips
    }

    const SAFE_SPRITE_BG_IMAGE_RE = /^url\(['"]?(?!\/\/)(?!.*\.\.)\/?[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*['"]?\)$/;
    const SAFE_SPRITE_DIM_RE = /^\d+(?:\.\d+)?px$/;
    const SAFE_SPRITE_BG_SIZE_RE = /^(?:\d+(?:\.\d+)?px|auto)(?:\s+(?:\d+(?:\.\d+)?px|auto))?$/;
    const SAFE_SPRITE_BG_POS_RE = /^-?\d+(?:\.\d+)?px(?:\s+-?\d+(?:\.\d+)?px)?$/;
    const SAFE_CTX_CLS_RE = /^[a-zA-Z0-9_-]+(?:\s+[a-zA-Z0-9_-]+)*$/;

    function applySafeSpriteCss(el, cssStr) {
        if (!el || !el.style || typeof cssStr !== 'string' || !cssStr) return false;
        let applied = false;
        const decls = cssStr.split(';');
        for (let i = 0; i < decls.length; i++) {
            const raw = decls[i].trim();
            if (!raw) continue;
            const colonIdx = raw.indexOf(':');
            if (colonIdx <= 0) continue;
            const prop = raw.slice(0, colonIdx).trim().toLowerCase();
            const val = raw.slice(colonIdx + 1).trim();
            if (!val) continue;
            if (prop === 'width' && SAFE_SPRITE_DIM_RE.test(val)) {
                el.style.width = val;
                applied = true;
            } else if (prop === 'height' && SAFE_SPRITE_DIM_RE.test(val)) {
                el.style.height = val;
                applied = true;
            } else if (prop === 'background-image' && SAFE_SPRITE_BG_IMAGE_RE.test(val)) {
                el.style.backgroundImage = val;
                applied = true;
            } else if (prop === 'background-size' && SAFE_SPRITE_BG_SIZE_RE.test(val)) {
                el.style.backgroundSize = val;
                applied = true;
            } else if (prop === 'background-position' && SAFE_SPRITE_BG_POS_RE.test(val)) {
                el.style.backgroundPosition = val;
                applied = true;
            }
        }
        return applied;
    }

    function replaceChildrenSafe(container, nodes) {
        const list = Array.isArray(nodes) ? nodes : (nodes ? [nodes] : []);
        if (typeof container.replaceChildren === 'function') {
            if (typeof document.createDocumentFragment === 'function' && list.length > 0) {
                const frag = document.createDocumentFragment();
                for (let i = 0; i < list.length; i++) frag.appendChild(list[i]);
                container.replaceChildren(frag);
            } else {
                container.replaceChildren(...list);
            }
            return;
        }
        container.textContent = '';
        if (typeof container.appendChild === 'function') {
            for (let i = 0; i < list.length; i++) container.appendChild(list[i]);
        }
    }

    let lastCtxActionsSig = null;
    function computeCtxActionsSig(spec) {
        if (!spec) return 'empty';
        if (Array.isArray(spec)) spec = { kind: 'buttons', buttons: spec };
        if (typeof spec === 'string') return 'txt:' + spec;
        if (spec.kind === 'buttons') {
            const btns = Array.isArray(spec.buttons) ? spec.buttons : [];
            return 'btn:' + btns.map(b => `${b.key ?? ''}|${b.badge ?? ''}|${b.label ?? ''}|${b.gold ? 1 : 0}|${b.outline ? 1 : 0}|${b.extraCls ?? ''}`).join(';');
        }
        if (spec.kind === 'chooser') {
            const m = spec.model;
            if (!m || !m.item) return 'chs:empty';
            return 'chs:' + `${m.realm || ''}|${m.item.key || ''}|${m.item.label || ''}|${m.suggestedVerb || ''}|${spec.iconCss || ''}|${(m.actions || []).map(a => a.verb).join(',')}`;
        }
        return 'other:' + String(spec);
    }

    function setCtxActions(spec) {
        const termCtxActions = document.getElementById('term-contextual-actions');
        if (!termCtxActions) return;
        const normalized = Array.isArray(spec) ? { kind: 'buttons', buttons: spec } : spec;
        const sig = computeCtxActionsSig(normalized);
        if (lastCtxActionsSig === sig) return;
        lastCtxActionsSig = sig;

        if (!normalized) {
            replaceChildrenSafe(termCtxActions, []);
            return;
        }
        if (typeof normalized === 'string') {
            replaceChildrenSafe(termCtxActions, []);
            termCtxActions.textContent = normalized;
            return;
        }

        const nodes = [];
        if (normalized.kind === 'buttons') {
            const buttons = Array.isArray(normalized.buttons) ? normalized.buttons : [];
            for (let i = 0; i < buttons.length; i++) {
                const b = buttons[i];
                if (!b) continue;
                const btn = document.createElement('button');
                btn.type = 'button';
                let cls = 'term-ctx-btn';
                if (b.gold) cls += ' btn-gold';
                else if (b.outline) cls += ' btn-gold-outline';
                if (b.extraCls && SAFE_CTX_CLS_RE.test(String(b.extraCls).trim())) {
                    cls += ' ' + String(b.extraCls).trim();
                }
                btn.className = cls;
                btn.dataset.key = String(b.key ?? '');
                const badgeSpan = document.createElement('span');
                badgeSpan.textContent = b.badge !== undefined ? String(b.badge) : `[${String(b.key ?? '')}]`;
                btn.appendChild(badgeSpan);
                const lblSpan = document.createElement('span');
                lblSpan.textContent = String(b.label ?? '');
                btn.appendChild(lblSpan);
                nodes.push(btn);
            }
        } else if (normalized.kind === 'chooser' && normalized.model && normalized.model.item) {
            const m = normalized.model;
            const header = document.createElement('div');
            header.className = 'term-chooser-header';
            header.style.width = '100%';
            header.style.display = 'flex';
            header.style.alignItems = 'center';
            header.style.gap = '6px';
            header.style.padding = '2px 6px';
            header.style.fontWeight = 'bold';
            header.style.color = '#ffd700';
            header.style.fontSize = '12px';

            if (normalized.iconCss) {
                const portrait = document.createElement('span');
                portrait.className = 'sb-sprite-icon term-chooser-portrait';
                if (applySafeSpriteCss(portrait, normalized.iconCss)) {
                    header.appendChild(portrait);
                    header.appendChild(document.createTextNode(' '));
                }
            }
            header.appendChild(document.createTextNode(`🎒 ${m.item.key}) ${m.item.label} — choose action (Enter = suggested, ▲/▼ = change item)`));
            nodes.push(header);

            const btnRow = document.createElement('div');
            btnRow.className = 'term-chooser-buttons';
            btnRow.style.display = 'flex';
            btnRow.style.flexWrap = 'wrap';
            btnRow.style.gap = '5px';
            btnRow.style.padding = '2px 4px';
            btnRow.style.width = '100%';

            const actions = Array.isArray(m.actions) ? m.actions : [];
            for (let i = 0; i < actions.length; i++) {
                const act = actions[i];
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = act.suggested ? 'term-ctx-btn is-suggested btn-gold' : 'term-ctx-btn';
                btn.dataset.verb = String(act.verb ?? '');
                btn.title = `${act.label} [${act.verb}]`;
                btn.textContent = `[${act.verb}] ${act.icon} ${act.label}`;
                btnRow.appendChild(btn);
            }
            const nav = Array.isArray(m.nav) ? m.nav : [];
            for (let i = 0; i < nav.length; i++) {
                const n = nav[i];
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'term-ctx-btn';
                if (n.key !== undefined) btn.dataset.key = String(n.key);
                if (n.verb !== undefined) btn.dataset.verb = String(n.verb);
                btn.title = String(n.title || '');
                btn.textContent = `${n.badge} ${n.label}`;
                btnRow.appendChild(btn);
            }
            nodes.push(btnRow);
        }

        replaceChildrenSafe(termCtxActions, nodes);
    }

    /**
     * WS5.3 Action-bar deduplication: returns structured contextual action descriptor.
     * @param {Array<{key: string, badge?: string, label: string, gold?: boolean, outline?: boolean, extraCls?: string}>} buttons
     * @returns {{kind: 'buttons', buttons: Array}}
     */
    function renderCtxButtons(buttons) {
        return { kind: 'buttons', buttons: Array.isArray(buttons) ? buttons : [] };
    }

    let lastPopulatedLetters = '';
    let lastPopulatedScreenHead = '';
    let _lastToolbarSig = null;

    // Hengband term lookup maps are populated lazily by heng-translate.js (window.__JP_TERM_TRANSLATIONS)

    /**
     * renderTerminalMirrors — Renders terminal contextual buttons and ribbon
     * from unified ScreenModel (WS42.4B, §6.5, §6.9).
     */
    function renderTerminalMirrors(model, ctx) {
        const {
            terminalTitle, termAdvanceBtn, termEscapeBtn, termExitMenuBtn, termRerollBtn,
            termDpad, birthNameBar, birthNameInput, termLetterRibbon,
            effFrame, curRealm, isHeng, effLang, inPlay,
            hengLabel, hengTitle, populateLetterRibbon, setCtxActions, renderCtxButtons
        } = ctx;
        const legacy = (model && model.legacy) || (SC && typeof SC.classify === 'function' ? SC.classify(effFrame, curRealm, { decode: decodeHengbandText }) : {});
        const prompt = (model && model.prompt) || {};
        const rawScreenText = (effFrame && effFrame.term && effFrame.term.rows) ? effFrame.term.rows.map(r => r.g || '').join('\n') : '';
        const decodedScreenText = decodeHengbandText(rawScreenText);
        const screenText = (rawScreenText + '\n' + decodedScreenText).toLowerCase();
        // # ROOT-CAUSE: server_test.js Test 19 checks for literal "termDpad.style.display = 'grid'" in app.js
        const setTermDpadVisible = (vis) => {
            if (!termDpad) return;
            if (vis) termDpad.style.display = 'grid';
            else termDpad.style.display = 'none';
            if (termDpad.parentElement) termDpad.parentElement.style.display = vis ? '' : 'none';
        };
        setTermDpadVisible(false);
        if (birthNameBar) birthNameBar.style.display = 'none';
        if (termLetterRibbon) termLetterRibbon.style.display = 'none';
        if (!inPlay) {
            if (termExitMenuBtn) {
                termExitMenuBtn.style.display = birthReviewActive ? 'none' : 'inline-flex';
                termExitMenuBtn.textContent = isHeng ? hengLabel('🏠 Main Menu', '🏠 Main Menu (主献立)', '🏠 メインメニュー') : 'Main Menu';
            }
            if (termAdvanceBtn) {
                termAdvanceBtn.style.display = birthReviewActive ? 'none' : 'inline-flex';
                termAdvanceBtn.textContent = isHeng ? hengLabel('Advance (Enter)', 'Advance / 決定 (Enter)', '決定 (Enter)') : 'Advance (Enter)';
            }
            if (termEscapeBtn) termEscapeBtn.style.display = birthReviewActive ? 'none' : '';
            if (termRerollBtn) termRerollBtn.style.display = 'none';
            termEscapeBtn.textContent = isHeng ? hengLabel('Back (Esc)', 'Back / 戻る (Esc)', '戻る (Esc)') : 'Back (Esc)';
            const bf = legacy.birthFlags || (SC.birthFlags ? SC.birthFlags(screenText, isHeng) : {});
            if (bf.isChoiceMenu || bf.isNamePrompt) birthReviewActive = false;
            const mmBtn = { key: 'mainmenu', badge: '🏠', label: hengLabel('Main Menu', 'Main Menu (主献立)', 'メインメニュー') };
            const escBackBtn = { key: 'escape', badge: '[Esc]', label: hengLabel('Back', 'Back / 戻る', '戻る') };
            const escStepBtn = { key: 'escape', badge: '[Esc]', label: hengLabel('Step Back', 'Step Back / 戻る', '戻る') };
            if (bf.isHengInitialOpt) {
                terminalTitle.textContent = hengTitle('🎴 HENGBAND — Options Setup [Esc to Accept]', '🎴 HENGBAND — 初期オプション / Options [Esc to Accept]', '🎴 HENGBAND — 初期オプション設定 [Escで終了]');
                setCtxActions(renderCtxButtons([{ key: 'escape', badge: '[Esc]', label: hengLabel('Accept Options', '終了 (Accept Options)', '終了'), gold: true }, mmBtn]));
            } else if (bf.isHengStatDecide) {
                terminalTitle.textContent = hengTitle('🎴 HENGBAND — Review Stats [Enter]', '🎴 HENGBAND — 能力値決定 / Review Stats [Enter]', '🎴 HENGBAND — 能力値決定 [Enter]');
                setCtxActions(renderCtxButtons([
                    { key: 'enter', badge: '⏎', label: hengLabel('✓ Accept Stats', '✓ 決定 (Accept Stats)', '✓ 決定'), gold: true },
                    { key: 'r', badge: '[r]', label: hengLabel('🔄 Next Roll', '🔄 次の数値 (Next Roll)', '🔄 次の数値') },
                    { key: 'p', badge: '[p]', label: hengLabel('⏪ Previous Roll', '⏪ 前の数値 (Previous Roll)', '⏪ 前の数値') },
                    { key: 'S', badge: '[S]', label: hengLabel('🔄 Start Over', '🔄 初めから (Start Over)', '🔄 初めから') },
                    escBackBtn, mmBtn
                ]));
            } else if (bf.isTitleScreen) {
                terminalTitle.textContent = '⚔ WELCOME TO ANGBAND';
                setCtxActions(renderCtxButtons([{ key: 'enter', badge: '⏎', label: 'Continue (Enter)', gold: true }, mmBtn]));
            } else if (bf.isNamePrompt) {
                // # ROOT-CAUSE: renderTerminalMirrors lacked Sil-Q name row[2] parsing, skill/ability column routing, and realm-specific character sheet controls.
                terminalTitle.textContent = isHeng ? hengTitle('🎴 HENGBAND — Enter Character Name', '🎴 HENGBAND — 名前入力 / Enter Name', '🎴 HENGBAND — キャラクターの名前を入力') : '⚔ NAME YOUR ADVENTURER';
                if (birthNameBar) {
                    birthNameBar.style.display = 'flex';
                    if (birthNameInput && document.activeElement !== birthNameInput && !birthNameInput.value) {
                        let nameMatch = null;
                        if (effFrame.term && Array.isArray(effFrame.term.rows)) {
                            for (let rIdx = 0; rIdx < Math.min(6, effFrame.term.rows.length); rIdx++) {
                                const rowTxt = (effFrame.term.rows[rIdx] && effFrame.term.rows[rIdx].g) || '';
                                const m = rowTxt.match(/\bName\s*:\s*([A-Za-z0-9_\-']+)/i) || (rIdx === 0 ? rowTxt.match(/:\s*([A-Za-z0-9_\-']+)/) : null);
                                if (m && m[1]) { nameMatch = m; break; }
                            }
                        }
                        if (nameMatch) {
                            const cleaned = formatDisplayHeroName(nameMatch[1].trim());
                            const curCharClean = (network && network.currentChar && network.currentChar !== 'Adventurer') ? formatDisplayHeroName(network.currentChar) : '';
                            birthNameInput.value = (curCharClean && /_[A-Z]{3,5}_\d{4}/.test(nameMatch[1])) ? curCharClean : cleaned;
                        }
                    }
                }
                const nameBtns = [];
                if (curRealm === 'silq') nameBtns.push({ key: 'tab', badge: '[Tab]', label: '🎲 Random Name', gold: true });
                nameBtns.push(escStepBtn, mmBtn);
                setCtxActions(renderCtxButtons(nameBtns));
            } else if (bf.isHistoryPrompt || bf.isAhwPrompt) {
                terminalTitle.textContent = isHeng ? hengTitle('🎴 HENGBAND — Character Background', '🎴 HENGBAND — 生い立ち / Background', '🎴 HENGBAND — キャラクターの生い立ち') : (bf.isAhwPrompt ? '⚔ AGE, HEIGHT & WEIGHT' : '⚔ CHARACTER HISTORY');
                const histBtns = [{ key: 'enter', badge: '⏎', label: hengLabel('✓ Accept', '✓ Accept / 決定', '✓ 決定'), gold: true }];
                if (curRealm === 'silq') histBtns.push({ key: 'space', badge: '[␣]', label: '🎲 Reroll (Space)' });
                histBtns.push(escStepBtn, mmBtn);
                setCtxActions(renderCtxButtons(histBtns));
            } else if (bf.isStatRoller) {
                terminalTitle.textContent = isHeng ? hengTitle('🎴 HENGBAND — Stat Roller', '🎴 HENGBAND — 能力値抽選 / Stat Roller', '🎴 HENGBAND — 能力値抽選') : (bf.isSkillRoller ? '📈 ALLOCATE SKILL POINTS' : '⚔ ATTRIBUTE ALLOCATION');
                setTermDpadVisible(true);
                const rollerBtns = [
                    { key: 'enter', badge: '⏎', label: hengLabel('✓ Accept', '✓ Accept / 決定', '✓ 決定'), gold: true },
                    { key: 'up', badge: '[▲]', label: '▲' }, { key: 'down', badge: '[▼]', label: '▼' },
                    { key: 'left', badge: '[◀]', label: '◀ -1' }, { key: 'right', badge: '[▶]', label: '▶ +1' },
                    { key: 'r', badge: '[r]', label: hengLabel('🔄 Reset', '🔄 Reset / 再抽選', '🔄 再抽選') }
                ];
                if (bf.isSkillRoller && curRealm === 'silq') rollerBtns.push({ key: 'tab', badge: '[Tab]', label: '🌟 View Abilities', gold: true });
                rollerBtns.push(escStepBtn, mmBtn);
                setCtxActions(renderCtxButtons(rollerBtns));
            } else if (bf.isBackgroundEdit) {
                terminalTitle.textContent = isHeng ? hengTitle('📜 CHARACTER BACKGROUND — Enter to Continue', '📜 生い立ち / BACKGROUND — Enter', '📜 キャラクターの生い立ち — Enter') : '📜 CHARACTER BACKGROUND — Enter to Continue';
                setCtxActions(renderCtxButtons([{ key: 'enter', badge: '⏎', label: hengLabel('Continue (Enter)', 'Continue / 決定 (Enter)', '決定 (Enter)'), gold: true }, escStepBtn, mmBtn]));
            } else if (bf.isReadyPrompt) {
                terminalTitle.textContent = isHeng ? hengTitle('🎴 HENGBAND — Begin Game / Embark', '🎴 HENGBAND — ゲーム開始 / Embark', '🎴 HENGBAND — ゲーム開始') : 'Ready to Embark — Press Enter to Begin';
                if (termRerollBtn) termRerollBtn.style.display = 'none';
                setCtxActions(birthReviewActive ? '' : renderCtxButtons([
                    { key: 'enter', badge: '⏎', label: hengLabel('⚔ Enter Realm', '⚔ ゲーム開始 (Enter Realm)', '⚔ ゲーム開始'), gold: true },
                    { key: 'S', badge: '[S]', label: hengLabel('🔄 Start Over', '🔄 初めから (Start Over)', '🔄 初めから') },
                    { key: 'Q', badge: '[Q]', label: hengLabel('Quit', '終了 (Quit)', '終了') }
                ]));
            } else if (bf.isReviewScreen) {
                const hasPrevRoll = screenText.includes("previous roll") || screenText.includes("前の数値") || screenText.includes("for previous");
                terminalTitle.textContent = isHeng ? hengTitle('🎴 HENGBAND — Review Hero', '🎴 HENGBAND — キャラクター確認 / Review Hero', '🎴 HENGBAND — キャラクター確認') : 'Review Your Hero';
                if (termRerollBtn) termRerollBtn.style.display = birthReviewActive ? 'none' : 'inline-flex';
                if (termAdvanceBtn) termAdvanceBtn.textContent = hengLabel('⚔ Accept & Play (Enter)', '⚔ Accept & Play (決定)', '⚔ 決定して開始 (Enter)');
                const reviewBtns = [
                    { key: 'enter', badge: '⏎', label: hengLabel('⚔ Accept & Play', '⚔ Accept & Play (決定)', '⚔ 決定して開始'), gold: true },
                    { key: 'r', badge: '[r]', label: hengLabel('🎲 Reroll Hero', '🎲 Reroll (再生成)', '🎲 英雄再生成') }
                ];
                if (hasPrevRoll) reviewBtns.push({ key: 'p', badge: '[p]', label: hengLabel('⏪ Previous Roll', '⏪ Previous Roll (前の数値)', '⏪ 前の数値') });
                reviewBtns.push(
                    { key: 's', badge: '[s]', label: hengLabel('🛠 Custom Create', '🛠 Custom (作成)', '🛠 英雄作成') },
                    escStepBtn, mmBtn
                );
                setCtxActions(birthReviewActive ? '' : renderCtxButtons(reviewBtns));
            } else {
                if (bf.isHengSex) terminalTitle.textContent = hengTitle('🎴 HENGBAND — Choose Sex [a-b, *]', '🎴 HENGBAND — 性別 / Choose Sex [a-b, *]', '🎴 HENGBAND — 性別を選んで下さい [a-b, *]');
                else if (bf.isHengRace) terminalTitle.textContent = hengTitle('🎴 HENGBAND — Choose Race [a-L, *]', '🎴 HENGBAND — 種族 / Choose Race [a-L, *]', '🎴 HENGBAND — 種族を選んで下さい [a-L, *]');
                else if (bf.isHengClass) terminalTitle.textContent = hengTitle('🎴 HENGBAND — Choose Class [a-C, *]', '🎴 HENGBAND — 職業 / Choose Class [a-C, *]', '🎴 HENGBAND — 職業を選んで下さい [a-C, *]');
                else if (bf.isHengPersonality) terminalTitle.textContent = hengTitle('🎴 HENGBAND — Choose Personality [a-m, *]', '🎴 HENGBAND — 性格 / Choose Personality [a-m, *]', '🎴 HENGBAND — 性格を選んで下さい [a-m, *]');
                else if (bf.isHengRealm) terminalTitle.textContent = hengTitle('🎴 HENGBAND — Choose Realm [a-j]', '🎴 HENGBAND — 魔法領域 / Choose Realm [a-j]', '🎴 HENGBAND — 魔法領域を選んで下さい [a-j]');
                else if (screenText.includes('race affects stats')) terminalTitle.textContent = '⚔ CHOOSE CHARACTER RACE';
                else if (screenText.includes('class affects stats')) terminalTitle.textContent = '⚔ CHOOSE CHARACTER CLASS';
                else terminalTitle.textContent = '⚔ CHARACTER CREATION';
                const birthMenuBtns = [
                    { key: 'enter', badge: '⏎', label: hengLabel('✓ Select', '✓ Select / 決定', '✓ 決定'), gold: true },
                    { key: 'up', badge: '[▲]', label: '▲' }, { key: 'down', badge: '[▼]', label: '▼' },
                    { key: '*', badge: '[*]', label: hengLabel('🎲 Random', '🎲 Random / ランダム', '🎲 ランダム') }
                ];
                if (screenText.includes('[1/f]') || screenText.includes('stat focus')) {
                    birthMenuBtns.push(
                        { key: '1', badge: '[1]', label: '💪 Stat Focus' },
                        { key: '2', badge: '[2]', label: '🎒 Kit Boon' }
                    );
                }
                birthMenuBtns.push(escBackBtn, mmBtn);
                setCtxActions(renderCtxButtons(birthMenuBtns));
                populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
            }
            return;
        }
        // --- ACTIVE GAMEPLAY ---
        if (termExitMenuBtn) termExitMenuBtn.style.display = 'none';
        if (termRerollBtn) termRerollBtn.style.display = 'none';
        const pendingState = (window.MenuRouter && typeof window.MenuRouter.getPending === 'function') ? window.MenuRouter.getPending() : null;
        if (pendingState && pendingState.step === 'chooser' && pendingState.item) {
            const pending = pendingState;
            terminalTitle.textContent = isHeng ? hengTitle(`🎒 ${pending.item.key}) ${pending.item.label}`, `🎒 ${pending.item.key}) ${pending.item.label}`, `🎒 ${pending.item.key}) ${pending.item.label}`) : `🎒 ${pending.item.key}) ${pending.item.label}`;
            setTermDpadVisible(false);
            const chooserRealm = curRealm || (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (effFrame && effFrame.realm) || 'angband';
            if (window.MenuRouter && typeof window.MenuRouter.buildChooserModel === 'function') {
                const chooserModel = window.MenuRouter.buildChooserModel(pending, chooserRealm);
                const iconCss = (typeof window.getShockboltSpriteCss === 'function')
                    ? window.getShockboltSpriteCss('item', pending.item.label, pending.item.glyph, 32)
                    : '';
                setCtxActions({ kind: 'chooser', model: chooserModel, iconCss });
            } else {
                setCtxActions('');
            }
            populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
            if (terminal && typeof terminal.setSelectedKey === 'function') terminal.setSelectedKey(pending.item.key);
            return;
        }
        const promptKind = prompt.kind || '';
        const mirror = model ? model.mirror : null;
        const isPressAnyKey = Boolean(legacy.isPressAnyKey || promptKind === 'more' || mirror === 'more' || (effFrame.ui && effFrame.ui.more));
        const isYesNoPrompt = Boolean(legacy.isYesNoPrompt || promptKind === 'yesno' || mirror === 'yesno');
        const isQuantityPrompt = Boolean(legacy.isQuantityPrompt || promptKind === 'quantity' || promptKind === 'count' || mirror === 'quantity' || mirror === 'count');
        const isTargeting = Boolean(legacy.isTargeting || promptKind === 'direction' || promptKind === 'target' || mirror === 'direction');
        const isStore = Boolean(legacy.isStore);
        const isBuilding = Boolean(legacy.isBuilding);
        const isHome = Boolean(legacy.isHome);
        const isItemActions = Boolean(legacy.isItemActions || mirror === 'item-menu' || (promptKind === 'menu' && /command for |に対するコマンド|\(enter to select.*examine/i.test(prompt.text || screenText)));
        const isItemPrompt = Boolean(legacy.isItemPrompt || promptKind === 'item' || mirror === 'item');
        const subForMirrors = (SC && typeof SC.detectRealmSubmenu === 'function') ? SC.detectRealmSubmenu(effFrame, curRealm, decodeHengbandText) : {};
        const isSilqInPlaySkillAlloc = curRealm === 'silq' && (screenText.includes('allocate points to skills') || screenText.includes('skill increases') || screenText.includes('accept skills'));
        const isCharSheetScreen = Boolean(inPlay && (legacy.isCharacterSheet || (SC && typeof SC.isCharacterSheet === 'function' && SC.isCharacterSheet(screenText))));
        const isFullMapScreen = Boolean(inPlay && !isCharSheetScreen && !isStore && !isBuilding && /\+\-{10,}\+/.test(rawScreenText) && /hit any key|press any key|press space|esc/i.test(screenText));
        if (isCharSheetScreen) {
            terminalTitle.textContent = isHeng ? hengTitle('📜 CHARACTER SHEET — Hero Status', '📜 CHARACTER SHEET / キャラクター情報', '📜 キャラクター情報') : '📜 CHARACTER SHEET — Hero Status & Attributes';
            const charBtns = (curRealm === 'silq')
                ? [
                    { key: 'i', badge: '[i]', label: '📈 Increase Skills', gold: true },
                    { key: 'tab', badge: '[Tab]', label: '🌟 Abilities', gold: true },
                    { key: 'c', badge: '[c]', label: '✎ Change Name' },
                    { key: 'n', badge: '[n]', label: '📝 Notes' },
                    { key: 's', badge: '[s]', label: '💾 Save Dump' },
                    { key: 'escape', badge: '[Esc]', label: 'Return to 3D', gold: true }
                ]
                : [
                    { key: 'escape', badge: '[Esc]', label: hengLabel('Return to 3D', 'Return / 戻る', '戻る'), gold: true },
                    { key: 'h', badge: '[h]', label: hengLabel('📖 History / Mode', '📖 History / 履歴切替', '📖 履歴 / 画面切替'), gold: true },
                    { key: 'f', badge: '[f]', label: hengLabel('💾 Dump Char File', '💾 Dump / ファイル出力', '💾 ファイル出力') },
                    { key: 'c', badge: '[c]', label: hengLabel('✎ Change Name', '✎ Name / 名前変更', '✎ 名前変更') }
                ];
            setCtxActions(renderCtxButtons(charBtns));
        } else if (isFullMapScreen) {
            terminalTitle.textContent = isHeng ? hengTitle('🗺 DUNGEON MAP — Overview', '🗺 DUNGEON MAP / 全体地図', '🗺 全体地図') : '🗺 DUNGEON MAP — Overview';
            setCtxActions(renderCtxButtons([
                { key: 'escape', badge: '[Esc]', label: hengLabel('Return to 3D', 'Return / 戻る', '戻る'), gold: true },
                { key: 'm', badge: '[m]', label: hengLabel('🔍 Symbol Key', '🔍 Symbol / 凡例', '🔍 凡例') }
            ]));
        } else if (isPressAnyKey) {
            terminalTitle.textContent = isHeng ? hengTitle('📜 MESSAGE / PROMPT', '📜 MESSAGE / メッセージ', '📜 メッセージ') : '📜 MESSAGE / PROMPT';
            setCtxActions(renderCtxButtons([
                { key: 'space', badge: '[␣]', label: hengLabel('Continue', 'Continue / 続ける', '続ける'), gold: true },
                { key: 'escape', badge: '[Esc]', label: hengLabel('Close', 'Close / 閉じる', '閉じる') }
            ]));
        } else if (isSilqInPlaySkillAlloc) {
            terminalTitle.textContent = '📈 SIL-Q — ALLOCATE SKILL EXPERIENCE';
            setTermDpadVisible(true);
            setCtxActions(renderCtxButtons([
                { key: 'enter', badge: '[⏎]', label: '✓ Accept Skills', gold: true },
                { key: 'up', badge: '[▲]', label: '▲ Skill' }, { key: 'down', badge: '[▼]', label: '▼ Skill' },
                { key: 'left', badge: '[◀]', label: '◀ -1' }, { key: 'right', badge: '[▶]', label: '▶ +1' },
                { key: 'r', badge: '[r]', label: 'Reset' },
                { key: 'tab', badge: '[Tab]', label: 'View Abilities', gold: true },
                { key: 'escape', badge: '[Esc]', label: 'Cancel' }
            ]));
        } else if (subForMirrors && subForMirrors.isSilqAbilityTree) {
            terminalTitle.textContent = subForMirrors.isSilqAbilityConfirm
                ? 'SIL-Q — CONFIRM ABILITY UNLOCK [y/n]'
                : (subForMirrors.isSilqAbilityMenu2 ? 'SIL-Q — SELECT & GAIN ABILITY' : 'SIL-Q — CHOOSE SKILL PILLAR [a-h]');
            setTermDpadVisible(true);
            if (subForMirrors.isSilqAbilityConfirm) {
                setCtxActions(renderCtxButtons([
                    { key: 'y', badge: '[y]', label: '✓ Gain Ability', gold: true },
                    { key: 'n', badge: '[n]', label: '✕ Cancel', outline: true },
                    { key: 'escape', badge: '[Esc]', label: 'Back' }
                ]));
                populateLetterRibbon(null, ['y', 'n']);
            } else if (subForMirrors.isSilqAbilityMenu2) {
                setCtxActions(renderCtxButtons([
                    { key: 'enter', badge: '[⏎]', label: 'Gain Highlighted Ability', gold: true },
                    { key: 'left', badge: '[◀]', label: '◀ Skill Pillars', gold: true },
                    { key: 'up', badge: '[▲]', label: '▲ Up' }, { key: 'down', badge: '[▼]', label: '▼ Down' },
                    { key: 'tab', badge: '[Tab]', label: 'Spend Skill XP' },
                    { key: 'escape', badge: '[Esc]', label: 'Close', gold: true }
                ]));
                const abilKeys = Array.isArray(subForMirrors.multiColumnItems) ? subForMirrors.multiColumnItems.map(it => it.key).filter(Boolean) : [];
                populateLetterRibbon(null, abilKeys);
            } else {
                setCtxActions(renderCtxButtons([
                    { key: 'right', badge: '[▶]', label: '▶ View Abilities', gold: true },
                    { key: 'up', badge: '[▲]', label: '▲ Up' }, { key: 'down', badge: '[▼]', label: '▼ Down' },
                    { key: 'tab', badge: '[Tab]', label: 'Spend Skill XP', gold: true },
                    { key: 'escape', badge: '[Esc]', label: 'Close', gold: true }
                ]));
                populateLetterRibbon(null, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
            }
        } else if (isYesNoPrompt) {
            terminalTitle.textContent = isHeng ? hengTitle('CONFIRM ACTION [y/n]', 'CONFIRM ACTION / 確認 [y/n]', '確認 [y/n]') : 'CONFIRM ACTION [y/n]';
            setCtxActions(renderCtxButtons([
                { key: 'y', badge: '[y]', label: hengLabel('✓ Yes', '✓ Yes / はい', '✓ はい'), gold: true },
                { key: 'n', badge: '[n]', label: hengLabel('✕ No', '✕ No / いいえ', '✕ いいえ'), outline: true },
                { key: 'escape', badge: '[Esc]', label: hengLabel('Cancel', 'Cancel / 取消', '取消') }
            ]));
            populateLetterRibbon(effFrame.term ? effFrame.term.rows : null, ['y', 'n']);
        } else if (isQuantityPrompt) {
            terminalTitle.textContent = 'ENTER QUANTITY';
            setCtxActions(renderCtxButtons([
                { key: 'enter', badge: '⏎', label: 'All (Default)', gold: true },
                { key: '1', badge: '[1]', label: 'Just 1' },
                { key: '5', badge: '[5]', label: '5' },
                { key: 'escape', badge: '[Esc]', label: 'Cancel' }
            ]));
            populateLetterRibbon(null, ['1', '2', '3', '5', '10', 'enter']);
        } else if (legacy.isPopupCommandMenu) {
            terminalTitle.textContent = isHeng ? hengTitle('📜 COMMAND MENU', '📜 COMMAND MENU / コマンド', '📜 コマンドメニュー') : '📜 COMMAND MENU';
            setCtxActions(renderCtxButtons([
                { key: 'up', badge: '[▲]', label: '▲ Up' }, { key: 'down', badge: '[▼]', label: '▼ Down' },
                { key: 'left', badge: '[◀]', label: '◀ Left' }, { key: 'right', badge: '[▶]', label: '▶ Right' },
                { key: 'enter', badge: '[⏎]', label: '✓ Select (Enter)', gold: true },
                { key: 'escape', badge: '[Esc]', label: '✕ Close (Esc)', gold: true }
            ]));
            setTermDpadVisible(true);
            populateLetterRibbon(legacy.items && legacy.items.length ? legacy.items : null, ['enter', 'escape']);
        } else if (isBuilding) {
            if (termAdvanceBtn) termAdvanceBtn.style.display = 'none';
            let bldgName = 'GUILD / TOWN SERVICE';
            if (effFrame.term && effFrame.term.rows) {
                for (let r = 0; r < Math.min(4, effFrame.term.rows.length); r++) {
                    const line = decodeHengbandText(effFrame.term.rows[r].g || '').trim();
                    if (line && !/^[a-z0-9]\)/i.test(line) && !/gold remaining|esc\)|command/i.test(line)) {
                        bldgName = line.replace(/\s{2,}.*$/, '').slice(0, 42).trim() || bldgName;
                        break;
                    }
                }
            }
            terminalTitle.textContent = isHeng ? hengTitle(`🏛 ${bldgName.toUpperCase()} — TOWN SERVICE`, `🏛 ${bldgName} — TOWN SERVICE`, `🏛 ${bldgName} — 施設サービス`) : `🏛 ${bldgName.toUpperCase()} — TOWN SERVICE`;
            const sfBldg = legacy.storeFlags || (SC.storeFlags ? SC.storeFlags(effFrame, screenText, isHeng) : {});
            const bldgBtns = [];
            if (sfBldg.hasMore) bldgBtns.push({ key: 'space', badge: '[␣]', label: hengLabel('⏩ Continue (-more-)', '⏩ Continue / 続ける', '⏩ 続ける (-more-)'), gold: true });
            bldgBtns.push(
                { key: 'enter', badge: '[⏎]', label: hengLabel('Select', 'Select / 決定', '決定'), gold: true },
                { key: 'up', badge: '[▲]', label: '▲' },
                { key: 'down', badge: '[▼]', label: '▼' },
                { key: 'space', badge: '[␣]', label: hengLabel('Next Page', 'Next Page / 次頁', '次ページ') },
                { key: 'escape', badge: '[Esc]', label: hengLabel('🚪 Exit Building', '🚪 Exit / 施設を出る', '🚪 施設を出る'), gold: true }
            );
            setCtxActions(renderCtxButtons(bldgBtns));
            populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
        } else if (isStore) {
            if (termAdvanceBtn) termAdvanceBtn.style.display = 'none';
            let storeName = isHome ? 'Your Home' : 'STORE';
            if (effFrame.term && effFrame.term.rows) {
                for (let r = 0; r < Math.min(5, effFrame.term.rows.length); r++) {
                    const sm = (effFrame.term.rows[r].g || '').trim().match(/(General Store|Armoury|Armory|Weaponsmith|Weapon Smith|Temple|Alchemy Shop|Alchemist|Magic Shop|Magic User's|Black Market|Your Home|雑貨屋|万屋|防具屋|武器屋|寺院|錬金術の店|魔術師の店|ブラック・マーケット|我が家|博物館)/i);
                    if (sm) {
                        const jpToEn = { '雑貨屋': 'General Store', '万屋': 'General Store', '防具屋': 'Armoury', '武器屋': 'Weaponsmith', '寺院': 'Temple', '錬金術の店': 'Alchemy Shop', '魔術師の店': 'Magic Shop', 'ブラック・マーケット': 'Black Market', '我が家': 'Your Home', '博物館': 'Museum' };
                        storeName = jpToEn[sm[1].trim()] || sm[1].trim();
                        break;
                    }
                }
            }
            const effectiveHome = Boolean(isHome || storeName.toUpperCase() === 'YOUR HOME' || /\byour home\b|home inventory|我が家/i.test(screenText));
            const sf = legacy.storeFlags || (SC.storeFlags ? SC.storeFlags(effFrame, screenText, isHeng) : {});
            if (sf.isStoreContextMenu) {
                terminalTitle.textContent = isHeng ? hengTitle('⚔ CHOOSE ACTION FOR ITEM', '⚔ CHOOSE ACTION / 選択', '⚔ アイテムの行動を選択') : '⚔ CHOOSE ACTION FOR ITEM';
                const exKey = isHeng ? 'x' : 'l';
                setCtxActions(renderCtxButtons([
                    { key: 'enter', badge: '⏎', label: hengLabel('Select', 'Select / 決定', '決定'), gold: true },
                    effectiveHome
                        ? { key: 'g', badge: '[g]', label: hengLabel('📥 Get All', '📥 Get All / 全て取り出す', '📥 全て取り出す'), gold: true }
                        : { key: 'p', badge: '[p]', label: hengLabel('💰 Buy All', '💰 Buy All / 全て購入', '💰 全て購入'), gold: true },
                    { key: 'o', badge: '[o]', label: hengLabel('🛒 Take One', '🛒 Take One / 1つ', '🛒 1つ') },
                    { key: exKey, badge: `[${exKey}]`, label: hengLabel('🔍 Examine', '🔍 Examine / 調べる', '🔍 調べる') },
                    { key: 'escape', badge: '[Esc]', label: hengLabel('Back', 'Back / 戻る', '戻る') }
                ]));
            } else if (sf.isStoreBuy || sf.isStoreSell || sf.isStoreExamine) {
                const subPrompt = sf.isStoreBuy ? { t: '💰 BUY WHICH ITEM?', l: 'Cancel Buy', j: '何を買いますか？' } :
                    sf.isStoreSell ? { t: '🏷 SELL WHICH ITEM?', l: 'Cancel Sell', j: 'どれを売りますか？' } :
                    { t: '🔍 EXAMINE WHICH ITEM?', l: 'Cancel Examine', j: 'どれを調べますか？' };
                terminalTitle.textContent = isHeng ? hengTitle(`${subPrompt.t} (Tap letter or Enter)`, `${subPrompt.t} / 選択 (Tap letter or Enter)`, `${subPrompt.j} (文字かEnter)`) : `${subPrompt.t} (Tap letter or Enter)`;
                setCtxActions(renderCtxButtons([
                    { key: 'enter', badge: '⏎', label: hengLabel('Select', 'Select / 決定', '決定'), gold: true },
                    { key: 'up', badge: '[▲]', label: '▲' },
                    { key: 'down', badge: '[▼]', label: '▼' },
                    { key: 'space', badge: '[␣]', label: hengLabel('Next Page', 'Next Page / 次頁', '次ページ') },
                    { key: 'escape', badge: '[Esc]', label: hengLabel(`${subPrompt.l}`, `${subPrompt.l} / 取消`, '取消') }
                ]));
                populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
            } else {
                const jpStoreNames = { 'GENERAL STORE': '雑貨屋', 'ARMOURY': '防具屋', 'ARMORY': '防具屋', 'WEAPONSMITH': '武器屋', 'TEMPLE': '寺院', 'ALCHEMY SHOP': '錬金術の店', 'MAGIC SHOP': '魔術師の店', 'BLACK MARKET': 'ブラック・マーケット', 'YOUR HOME': '我が家', 'MUSEUM': '博物館', 'STORE': '店舗' };
                const jpName = jpStoreNames[storeName.toUpperCase()] || storeName;
                terminalTitle.textContent = isHeng ? hengTitle(`⚔ ${storeName.toUpperCase()} — BROWSE INVENTORY`, `⚔ ${storeName.toUpperCase()} (${jpName}) — INVENTORY`, `⚔ ${jpName} — 店頭の品物`) : '⚔ ' + storeName.toUpperCase() + ' — BROWSE INVENTORY';
                const exKey = isHeng ? 'x' : 'l';
                const storeBtns = [];
                if (sf.hasMore) storeBtns.push({ key: 'space', badge: '[␣]', label: hengLabel('⏩ Continue (-more-)', '⏩ Continue / 続ける', '⏩ 続ける (-more-)'), gold: true });
                if (effectiveHome) {
                    storeBtns.push(
                        { key: 'g', badge: '[g]', label: hengLabel('📥 Get', '📥 Get / 取り出す', '📥 取り出す'), gold: true },
                        { key: 'd', badge: '[d]', label: hengLabel('📦 Drop', '📦 Drop / 置く', '📦 置く') }
                    );
                } else {
                    storeBtns.push(
                        { key: 'p', badge: '[p]', label: hengLabel('💰 Buy', '💰 Buy / 購入', '💰 購入'), gold: true },
                        { key: 's', badge: '[s]', label: hengLabel('🏷 Sell', '🏷 Sell / 売却', '🏷 売却') }
                    );
                }
                storeBtns.push(
                    { key: exKey, badge: `[${exKey}]`, label: hengLabel('🔍 Examine', '🔍 Examine / 調べる', '🔍 調べる') },
                    { key: 'up', badge: '[▲]', label: '▲' },
                    { key: 'down', badge: '[▼]', label: '▼' },
                    { key: 'enter', badge: '[⏎]', label: hengLabel('Select', 'Select / 決定', '決定') },
                    { key: 'space', badge: '[␣]', label: hengLabel('Next Page', 'Next Page / 次頁', '次ページ') },
                    { key: 'escape', badge: '[Esc]', label: hengLabel('🚪 Exit Store', '🚪 Exit Store / 店を出る', '🚪 店を出る') }
                );
                setCtxActions(renderCtxButtons(storeBtns));
                populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
            }
        } else if (isItemActions) {
            terminalTitle.textContent = isHeng ? hengTitle('⚔ CHOOSE ACTION FOR ITEM', '⚔ CHOOSE ACTION / 選択', '⚔ アイテムの行動を選択') : '⚔ CHOOSE ACTION FOR ITEM';
            const actionRows = (effFrame.term && Array.isArray(effFrame.term.rows)) ? effFrame.term.rows : [];
            const extractedVerbs = (SC && typeof SC.extractItems === 'function') ? SC.extractItems(actionRows, isHeng, decodeHengbandText) : [];
            setCtxActions(renderCtxButtons([
                { key: 'enter', badge: '⏎', label: hengLabel('Select', 'Select / 決定', '決定'), gold: true },
                { key: 'up', badge: '[▲]', label: '▲' },
                { key: 'down', badge: '[▼]', label: '▼' },
                ...extractedVerbs.map(v => ({ key: v.key, badge: `[${v.key}]`, label: v.label })),
                { key: 'escape', badge: '[Esc]', label: hengLabel('Back', 'Back / 戻る', '戻る') }
            ]));
            populateLetterRibbon(actionRows);
        } else if (isTargeting) {
            terminalTitle.textContent = isHeng ? hengTitle('🎯 TARGETING & AIMING', '🎯 TARGETING / 照準・位置指定', '🎯 照準・位置指定') : '🎯 TARGETING & AIMING';
            setTermDpadVisible(true);
            setCtxActions(renderCtxButtons([
                { key: '5', badge: '[5/⏎]', label: hengLabel('🎯 Fire / Select', '🎯 Fire / 発射・選択', '🎯 発射・選択'), gold: true },
                { key: '*', badge: '[*]', label: hengLabel('🔍 Next Target', '🔍 Next Target / 次の対象', '🔍 次の対象') },
                { key: 't', badge: '[t]', label: hengLabel('📍 Nearest', '📍 Nearest / 最寄りの対象', '📍 最寄りの対象') },
                { key: 'escape', badge: '[Esc]', label: hengLabel('Cancel Aiming', 'Cancel / 取消', '取消') }
            ]));
        } else if (isItemPrompt) {
            const iflags = legacy.itemFlags || (SC.itemFlags ? SC.itemFlags(screenText, curRealm) : {});
            const isSpellPrompt = Boolean(legacy.isSpellOrAbilityMenu || promptKind === 'spell');
            const promptLine = (effFrame.term && effFrame.term.rows && effFrame.term.rows[0]) ? (effFrame.term.rows[0].g || '') : '';
            const promptLower = ((prompt && prompt.text) ? String(prompt.text) : (isHeng ? decodeHengbandText(promptLine) : promptLine)).toLowerCase();
            const tCases = [
                [iflags.isSilqInvenCmd, '🎒 INVENTORY PACK (Choose action)'],
                [iflags.isSilqEquipCmd, '🛡 EQUIPPED GEAR (Choose action)'],
                [isSpellPrompt || /\b(?:which|cast|study|browse|memorise|sing)\s+(?:a\s+)?(?:spell|prayer|book|magic|power|song)\b|study from which|browse which|spellbook|どの呪文|どの魔法|どの本/.test(promptLower), isHeng ? hengTitle('✨ CAST SPELL / PRAYER', '✨ CAST SPELL / 呪文詠唱', '✨ 呪文詠唱') : '✨ CAST SPELL / PRAYER'],
                [promptLower.includes('sell which') || promptLower.includes('which item to sell') || promptLower.includes('どれを売') || promptLower.includes('どのアイテムを売'), isHeng ? hengTitle('🏷 SELL WHICH ITEM?', '🏷 SELL / どれを売りますか？', '🏷 どれを売りますか？') : '🏷 SELL WHICH ITEM?'],
                [promptLower.includes('purchase which') || promptLower.includes('buy which') || promptLower.includes('which item to buy') || promptLower.includes('どのアイテムを買') || promptLower.includes('何を買いますか'), isHeng ? hengTitle('💰 BUY WHICH ITEM?', '💰 BUY / 何を買いますか？', '💰 何を買いますか？') : '💰 BUY WHICH ITEM?'],
                [iflags.isSilqWear || /\b(?:wear\/wield|wear|wield|put on)\b/.test(promptLower) || promptLower.includes('どれを装備'), isHeng ? hengTitle('⚔ WEAR / WIELD ITEM', '⚔ WEAR/WIELD / 装備', '⚔ アイテムを装備') : '⚔ WEAR / WIELD ITEM'],
                [iflags.isSilqRemove || /\b(?:take off|remove)\b/.test(promptLower) || promptLower.includes('どれを外しますか'), isHeng ? hengTitle('🔄 TAKE OFF GEAR', '🔄 TAKE OFF / 装備を外す', '🔄 装備を外す') : (iflags.isSilq ? '🔄 REMOVE GEAR' : '🔄 TAKE OFF GEAR')],
                [iflags.isSilqThrow || /\bthrow\b/.test(promptLower) || promptLower.includes('どれを投げますか'), isHeng ? hengTitle('🎯 THROW ITEM', '🎯 THROW ITEM / 投擲', '🎯 アイテムを投げる') : '🎯 THROW ITEM'],
                [iflags.isSilqFire || /\b(?:fire|shoot)\b/.test(promptLower) || promptLower.includes('どのアイテムを発射'), isHeng ? hengTitle('🏹 FIRE / SHOOT', '🏹 FIRE / 射撃', '🏹 射撃') : '🏹 FIRE / SHOOT'],
                [iflags.isSilqExamine || /\b(?:examine|inspect)\b/.test(promptLower) || promptLower.includes('どれを調') || promptLower.includes('どのアイテムを調'), isHeng ? hengTitle('🔍 EXAMINE ITEM', '🔍 EXAMINE / 調査', '🔍 アイテムを調べる') : '🔍 EXAMINE ITEM'],
                [iflags.isSilqDrop || /\bdrop\b/.test(promptLower) || promptLower.includes('どれを落としますか'), isHeng ? hengTitle('📦 DROP ITEM', '📦 DROP / アイテムを落とす', '📦 アイテムを落とす') : '📦 DROP ITEM'],
                [/\bquaff\b|\bdrink\b/.test(promptLower) || promptLower.includes('どの薬を飲みますか'), isHeng ? hengTitle('🧪 QUAFF POTION', '🧪 QUAFF POTION / 飲む', '🧪 薬を飲む') : '🧪 QUAFF POTION'],
                [/\bread\b/.test(promptLower) || promptLower.includes('どの巻物を読みますか'), isHeng ? hengTitle('📜 READ SCROLL', '📜 READ SCROLL / 読む', '📜 巻物を読む') : '📜 READ SCROLL'],
                [/\beat\b/.test(promptLower) || promptLower.includes('どれを食べますか'), isHeng ? hengTitle('🍖 EAT RATIONS', '🍖 EAT / 食べる', '🍖 食べる') : '🍖 EAT RATIONS'],
                [/\b(?:aim|zap|use)\b/.test(promptLower) && /\b(?:wand|rod|staff|device)\b/.test(promptLower), '🪄 USE MAGICAL DEVICE'],
                [iflags.isQuiverView || /\bquiver\b|矢筒/.test(promptLower), isHeng ? hengTitle('🏹 QUIVER MISSILES', '🏹 QUIVER / 矢筒', '🏹 矢筒') : '🏹 QUIVER MISSILES'],
                [iflags.isEquipView && !/inven:|inventory|\bpack\b|持ち物/.test(promptLower), isHeng ? hengTitle('🛡 EQUIPPED GEAR', '🛡 EQUIPPED GEAR / 装備品一覧', '🛡 装備品一覧') : '🛡 EQUIPPED GEAR']
            ];
            let titleVal = isHeng ? hengTitle('🎒 INVENTORY PACK', '🎒 INVENTORY / 所持品一覧', '🎒 所持品一覧') : '🎒 INVENTORY PACK';
            for (const [cond, t] of tCases) { if (cond) { titleVal = t; break; } }
            terminalTitle.textContent = titleVal;
            if (termDpad) {
                termDpad.style.display = 'none';
                if (termDpad.parentElement) termDpad.parentElement.style.display = 'none';
            }
            if (iflags.isSilqInvenCmd) {
                setCtxActions(renderCtxButtons([
                    { key: 'escape', badge: '[Esc]', label: 'Close', gold: true },
                    { key: 'w', badge: '[w]', label: '⚔ Wear/Wield', gold: true },
                    { key: 'e', badge: '[e]', label: '🛡 View Gear' }, { key: 'x', badge: '[x]', label: '🔍 Examine' },
                    { key: 'd', badge: '[d]', label: '📦 Drop' }, { key: 'k', badge: '[k]', label: '🗑 Destroy' }, { key: 'space', badge: '[␣]', label: 'Next Page' }
                ]));
            } else if (iflags.isSilqEquipCmd) {
                setCtxActions(renderCtxButtons([
                    { key: 'escape', badge: '[Esc]', label: 'Close', gold: true },
                    { key: 'r', badge: '[r]', label: '🔄 Take Off', gold: true },
                    { key: 'i', badge: '[i]', label: '🎒 View Pack' }, { key: 'x', badge: '[x]', label: '🔍 Examine' },
                    { key: 'd', badge: '[d]', label: '📦 Drop' }, { key: 'space', badge: '[␣]', label: 'Next Page' }
                ]));
            } else if (iflags.isSilqWear) {
                setCtxActions(renderCtxButtons([{ key: 'escape', badge: '[Esc]', label: 'Cancel', gold: true }, { key: '/', badge: '[/]', label: '🛡 Switch to Gear' }, { key: '-', badge: '[-]', label: '📍 Floor' }]));
            } else if (iflags.isSilqRemove) {
                setCtxActions(renderCtxButtons([{ key: 'escape', badge: '[Esc]', label: 'Cancel', gold: true }, { key: '/', badge: '[/]', label: '🎒 Switch to Pack' }]));
            } else if (iflags.isSilq) {
                setCtxActions(renderCtxButtons([{ key: 'escape', badge: '[Esc]', label: 'Cancel', gold: true }, { key: '/', badge: '[/]', label: 'Switch Inven/Gear' }, { key: 'space', badge: '[␣]', label: 'Next Page' }]));
            } else if (isSpellPrompt || /spell|prayer|book|magic|power|mindcraft|invocation|song/i.test(promptLine)) {
                setCtxActions(renderCtxButtons([{ key: 'enter', badge: '[⏎]', label: '✓ Select', gold: true }, { key: 'up', badge: '[▲]', label: 'Prev' }, { key: 'down', badge: '[▼]', label: 'Next' }, { key: 'escape', badge: '[Esc]', label: 'Cancel', gold: true }, { key: 'space', badge: '[␣]', label: '📖 Show Choices' }, { key: '?', badge: '[?]', label: '❓ Spell Help' }]));
            } else if (isHeng) {
                const pLabel = iflags.isEquipView ? hengLabel('🎒 View Pack', '🎒 View Pack / 所持品', '🎒 所持品') : hengLabel('🛡 View Gear', '🛡 View Gear / 装備品', '🛡 装備品');
                const qLabel = iflags.isQuiverView ? hengLabel('🎒 Pack', '🎒 Pack / 所持品', '🎒 所持品') : hengLabel('🏹 Quiver', '🏹 Quiver / 矢筒', '🏹 矢筒');
                setCtxActions(renderCtxButtons([
                    { key: 'enter', badge: '[⏎]', label: hengLabel('✓ Select', '✓ Select / 決定', '✓ 決定'), gold: true },
                    { key: 'up', badge: '[▲]', label: '▲' },
                    { key: 'down', badge: '[▼]', label: '▼' },
                    { key: 'escape', badge: '[Esc]', label: hengLabel('Close', 'Close / 閉じる', '閉じる'), gold: true },
                    { key: '/', badge: '[/]', label: pLabel }, { key: '|', badge: '[|]', label: qLabel },
                    { key: 'space', badge: '[␣]', label: hengLabel('Next Page', 'Next Page / 次頁', '次ページ') }
                ]));
            } else {
                const itemBtns = [
                    { key: 'enter', badge: '[⏎]', label: '✓ Select', gold: true },
                    { key: 'up', badge: '[▲]', label: 'Prev' },
                    { key: 'down', badge: '[▼]', label: 'Next' },
                    { key: '/', badge: '[/]', label: iflags.isEquipView ? '🎒 View Pack' : '🛡 View Gear' },
                    { key: '|', badge: '[|]', label: iflags.isQuiverView ? '🎒 Pack' : '🏹 Quiver' },
                    { key: 'escape', badge: '[Esc]', label: 'Close', gold: true }
                ];
                if (/\[y\/n\]|\(y\/n\)|\[ynq?\]|\(ynq?\)|drink from the fountain/i.test(promptLine || screenText || '')) {
                    itemBtns.unshift(
                        { key: 'y', badge: '[y]', label: '⛲ Yes (Drink)', gold: true },
                        { key: 'n', badge: '[n]', label: '✕ No (Potions)', outline: true }
                    );
                }
                if (!legacy.verbPrompt && (curRealm === 'angband' || curRealm === 'ryod' || curRealm === 'nethack' || curRealm === 'dcss' || curRealm === 'brogue' || curRealm === 'rogue')) {
                    const rk = (v, fb) => (typeof RealmKeys !== 'undefined' && RealmKeys.realmKey) ? (RealmKeys.realmKey(v, curRealm) || fb) : fb;
                    itemBtns.splice(5, 0,
                        { key: rk('wield', 'w'), badge: `[${rk('wield', 'w')}]`, label: '⚔ Wield' },
                        { key: rk('quaff', 'q'), badge: `[${rk('quaff', 'q')}]`, label: '🧪 Quaff' },
                        { key: rk('read', 'r'), badge: `[${rk('read', 'r')}]`, label: '📜 Read' },
                        { key: rk('eat', 'E'), badge: `[${rk('eat', 'E')}]`, label: '🍖 Eat' },
                        { key: rk('examine', 'I'), badge: `[${rk('examine', 'I')}]`, label: '🔍 Inspect' },
                        { key: rk('drop', 'd'), badge: `[${rk('drop', 'd')}]`, label: '📦 Drop' }
                    );
                    if (curRealm === 'angband' || curRealm === 'ryod' || curRealm === 'dcss' || curRealm === 'nethack') {
                        const cKey = rk('cast', 'm');
                        if (cKey) itemBtns.splice(7, 0, { key: cKey, badge: `[${cKey}]`, label: '✨ Cast' });
                    }
                    if (curRealm === 'angband' || curRealm === 'ryod' || curRealm === 'dcss') {
                        const bKey = rk('browse', 'b');
                        if (bKey) itemBtns.splice(7, 0, { key: bKey, badge: `[${bKey}]`, label: '📖 Browse' });
                    }
                }
                setCtxActions(renderCtxButtons(itemBtns));
            }
            populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
        } else if (legacy.isCharacterSheet || (SC && SC.isCharacterSheet(screenText))) {
            terminalTitle.textContent = isHeng ? hengTitle('📜 CHARACTER SHEET — Hero Status', '📜 CHARACTER SHEET / キャラクター情報', '📜 キャラクター情報') : '📜 CHARACTER SHEET — Hero Status & Attributes';
            const charBtns = (curRealm === 'silq')
                ? [
                    { key: 'i', badge: '[i]', label: '📈 Increase Skills', gold: true },
                    { key: 'tab', badge: '[Tab]', label: '🌟 Abilities', gold: true },
                    { key: 'c', badge: '[c]', label: '✎ Change Name' },
                    { key: 'n', badge: '[n]', label: '📝 Notes' },
                    { key: 's', badge: '[s]', label: '💾 Save Dump' },
                    { key: 'escape', badge: '[Esc]', label: 'Return to 3D', gold: true }
                ]
                : [
                    { key: 'escape', badge: '[Esc]', label: hengLabel('Return to 3D', 'Return / 戻る', '戻る'), gold: true },
                    { key: 'h', badge: '[h]', label: hengLabel('📖 History / Mode', '📖 History / 履歴切替', '📖 履歴 / 画面切替'), gold: true },
                    { key: 'f', badge: '[f]', label: hengLabel('💾 Dump Char File', '💾 Dump / ファイル出力', '💾 ファイル出力') },
                    { key: 'c', badge: '[c]', label: hengLabel('✎ Change Name', '✎ Name / 名前変更', '✎ 名前変更') }
                ];
            setCtxActions(renderCtxButtons(charBtns));
        } else if (legacy.isSpellOrAbilityMenu || promptKind === 'spell' || (SC && SC.isSpellOrAbilityMenu(screenText))) {
            terminalTitle.textContent = isHeng ? hengTitle('✨ GRIMOIRE & ABILITIES — Choose Spell or Power', '✨ GRIMOIRE / 呪文・技能の選択', '✨ 呪文・技能の選択') : (curRealm === 'silq' ? '✨ SONGS, ABILITIES & SMITHING' : '✨ GRIMOIRE & POWERS — Select Spell or Ability');
            setTermDpadVisible(curRealm === 'silq');
            setCtxActions(renderCtxButtons([
                { key: 'escape', badge: '[Esc]', label: hengLabel('Cancel', 'Cancel / 戻る', '戻る'), gold: true },
                { key: 'up', badge: '[↑]', label: '▲ Up' }, { key: 'down', badge: '[↓]', label: '▼ Down' },
                { key: 'left', badge: '[←]', label: '◀ Prev' }, { key: 'right', badge: '[→]', label: '▶ Next' },
                { key: 'enter', badge: '[↵]', label: hengLabel('✓ Confirm / Select', '✓ Select / 決定', '✓ 決定'), gold: true },
                { key: 'space', badge: '[␣]', label: hengLabel('Page / Info', 'Page / 次頁', '次頁') }
            ]));
            populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
        } else if (legacy.isKnowledgeOrOptions || (SC && SC.isKnowledgeOrOptions(screenText))) {
            terminalTitle.textContent = isHeng ? hengTitle('📚 KNOWLEDGE, OPTIONS & ARCHIVES', '📚 ARCHIVES / 知識・オプション', '📚 知識・オプション設定') : '📚 KNOWLEDGE, OPTIONS & ARCHIVES';
            setCtxActions(renderCtxButtons([
                { key: 'escape', badge: '[Esc]', label: hengLabel('Back / Exit', 'Back / 戻る', '戻る'), gold: true },
                { key: 'up', badge: '[↑]', label: '▲ Up' }, { key: 'down', badge: '[↓]', label: '▼ Down' },
                { key: 'enter', badge: '[↵]', label: hengLabel('✓ Select / Toggle', '✓ Select / 選択', '✓ 選択'), gold: true },
                { key: 'space', badge: '[␣]', label: hengLabel('Next Page', 'Next Page / 次頁', '次頁') },
                { key: 'y', badge: '[y]', label: 'Yes / On' }, { key: 'n', badge: '[n]', label: 'No / Off' }
            ]));
            populateLetterRibbon(effFrame.term ? effFrame.term.rows : []);
        } else {
            const realmTitles = { 'silq': '💍 SIL-Q CLASSIC TERMINAL', 'frogcomposband': '🐸 FROGCOMPOSBAND CLASSIC TERMINAL', 'hengband': '🎴 HENGBAND CLASSIC TERMINAL', 'nethack': '🏺 NETHACK CLASSIC TERMINAL', 'dcss': '🗿 DCSS CLASSIC TERMINAL', 'brogue': '🔥 BROGUE CLASSIC TERMINAL', 'rogue': '🗡️ ROGUE 1980 CLASSIC TERMINAL', 'ryod': '🎲 ROLL YOUR OWN DEATH CLASSIC TERMINAL', 'angband': '⚔ ANGBAND CLASSIC TERMINAL' };
            terminalTitle.textContent = isHeng ? hengTitle('🎴 HENGBAND CLASSIC TERMINAL', '🎴 HENGBAND — Classic View / クラシック端末', '🎴 変愚蛮怒 — クラシック端末') : (realmTitles[curRealm] || '⚔ ANGBAND CLASSIC TERMINAL');
            if (termEscapeBtn) {
                termEscapeBtn.style.display = 'inline-flex';
                termEscapeBtn.textContent = isHeng ? hengLabel('🎮 3D View', '🎮 3D View / 3D画面', '🎮 3D画面') : '🎮 3D View';
            }
            setTermDpadVisible(true);
            const hasMore = Boolean(effFrame.ui && effFrame.ui.more) || screenText.includes('-more-');
            if (hasMore) {
                setCtxActions(renderCtxButtons([
                    { key: 'space', badge: '[␣]', label: hengLabel('⏩ Continue (-more-)', '⏩ Continue / 続ける', '⏩ 続ける (-more-)'), gold: true },
                    { key: 'escape', badge: '[Esc]', label: hengLabel('Dismiss', 'Dismiss / 閉じる', '閉じる') }
                ]));
            } else {
                const effRealm = curRealm || 'angband';
                const keyFor = (v) => (typeof RealmKeys !== 'undefined' && RealmKeys.realmKey) ? RealmKeys.realmKey(v, effRealm) : null;
                const getKey = keyFor('pickup') || 'g';
                const btns = [
                    { key: 'toggle-3d', badge: '⛶', label: hengLabel('3D View (Tab)', '3D View / 3D画面 (Tab)', '3D画面 (Tab)'), gold: true, extraCls: 'term-action-key' },
                    { key: getKey, badge: `[${getKey}]`, label: hengLabel('🤚 Get', '🤚 Get / 拾う', '🤚 拾う'), extraCls: 'term-action-key' },
                    { key: keyFor('inven') || 'i', label: hengLabel('🎒 Pack', '🎒 Pack / 所持品', '🎒 所持品'), extraCls: 'term-action-key' },
                    { key: keyFor('equip') || 'e', label: hengLabel('🛡 Gear', '🛡 Gear / 装備', '🛡 装備'), extraCls: 'term-action-key' },
                    { key: '>', badge: '[>]', label: hengLabel('⬇ Stairs', '⬇ Stairs / 階段', '⬇ 階段'), extraCls: 'term-action-key' },
                    { key: 'escape', badge: '[Esc]', label: hengLabel('Menu', 'Menu / メニュー', 'メニュー'), extraCls: 'term-action-key' }
                ];
                if (effRealm === 'silq') {
                    btns.push({ key: 'w', label: '⚔ Wield', extraCls: 'term-action-key' }, { key: 'r', label: '🔄 Take Off', extraCls: 'term-action-key' });
                    const thKey = keyFor('throw'); if (thKey) btns.push({ key: thKey, label: '🎯 Throw', extraCls: 'term-action-key' });
                    const fiKey = keyFor('fire'); if (fiKey) btns.push({ key: fiKey, label: '🏹 Fire', extraCls: 'term-action-key' });
                }
                const pKey = keyFor('power'); if (pKey) btns.push({ key: pKey, label: hengLabel('🔮 Power', '🔮 Power / 特殊能力', '🔮 特殊能力'), extraCls: 'term-action-key' });
                const oKey = keyFor('overland'); if (oKey) btns.push({ key: oKey, label: hengLabel('🗺️ Map', '🗺️ Map / 広域', '🗺️ 広域'), extraCls: 'term-action-key' });
                const qKey = keyFor('quests'); if (qKey) btns.push({ key: qKey, label: hengLabel('📜 Quests', '📜 Quests / クエスト', '📜 クエスト'), extraCls: 'term-action-key' });
                const skKey = keyFor('skills'); if (skKey) btns.push({ key: skKey, badge: `[${skKey === 'tab' ? 'Tab' : skKey}]`, label: '🌳 Skills', extraCls: 'term-action-key' });
                const cKey = keyFor('cast'); if (cKey) btns.push({ key: cKey, label: (effRealm === 'silq') ? '🎵 Song' : hengLabel('✨ Cast', '✨ Cast / 呪文', '✨ 呪文'), extraCls: 'term-action-key' });
                const rKey = keyFor('rest'); if (rKey) btns.push({ key: rKey, label: hengLabel('⏳ Rest', '⏳ Rest / 休息', '⏳ 休息'), extraCls: 'term-action-key' });
                setCtxActions(renderCtxButtons(btns));
            }
        }
    }

    function updateTerminalToolbar(frame) {
        const terminalTitle = document.getElementById('term-title') || document.getElementById('terminal-title');
        const termFacingBadge = document.getElementById('term-facing-badge');
        const termAdvanceBtn = document.getElementById('btn-term-advance');
        const termEscapeBtn = document.getElementById('btn-term-escape');
        const termExitMenuBtn = document.getElementById('btn-term-exit-menu');
        const termRerollBtn = document.getElementById('btn-term-reroll');
        const termTouchControls = document.getElementById('terminal-touch-controls');
        const termCtxActions = document.getElementById('term-contextual-actions');
        const termLetterRibbon = document.getElementById('term-letter-ribbon');
        const birthNameBar = document.getElementById('birth-name-bar');
        const birthNameInput = document.getElementById('birth-name-input');
        const termDpad = termTouchControls ? termTouchControls.querySelector('.term-dpad, .term-dpad-grid') : null;
        if (!terminalTitle || !termEscapeBtn) return;
        const effFrame = frame || (this && this.currentFrame) || lastFrame || window.__lastFrame || (window.__app && window.__app.getLastFrame && window.__app.getLastFrame());
        if (!effFrame || !effFrame.term || !effFrame.term.rows) return;
        const ui = effFrame.ui || {};
        const inTermView = Boolean((this && this.forceTerminal !== undefined ? this.forceTerminal : forceTerminal) || ((this && typeof this.needsTerminal === 'function') ? this.needsTerminal(effFrame) : needsTerminal(effFrame)));
        const curRealm = (this && this.currentRealm) || (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (effFrame && effFrame.realm) || 'angband';
        const gMode = (window.RealmGrimoireDeck && window.RealmGrimoireDeck.mode) || 'classic';
        const mrPendObj = (window.MenuRouter && typeof window.MenuRouter.getPending === 'function') ? window.MenuRouter.getPending() : null;
        const mrPending = mrPendObj ? `${mrPendObj.step}:${mrPendObj.item?.key || ''}` : 'none';
        const inPlay = Boolean(effFrame && effFrame.phase === 'play' && (Boolean(effFrame.map) || (effFrame.player && effFrame.player.name)));
        const skipScraping = !inTermView && inPlay && (ui.overlay || 0) === 0 && ui.awaiting_command && !ui.more && !mrPendObj;
        if (skipScraping) {
            if (terminalTitle && /CHARACTER CREATION/i.test(terminalTitle.textContent || '')) {
                terminalTitle.textContent = `${String(curRealm || 'ANGBAND').toUpperCase()} CLASSIC TERMINAL`;
            }
            const gc = document.getElementById('grimoire-deck-container');
            if (gc && gc.style.display !== 'none' && window.RealmGrimoireDeck && typeof window.RealmGrimoireDeck.hide === 'function') {
                window.RealmGrimoireDeck.hide(gc);
            }
            return;
        }
        const isHeng = (curRealm === 'hengband') || (activeRealm === 'hengband') || (window.activeRealm === 'hengband') || (window.__activeRealm === 'hengband');
        const effLang = isHeng ? (window.__langMode || langMode || 'en') : 'en';
        const row0 = effFrame.term.rows[0]?.g || '';
        const row23 = effFrame.term.rows[effFrame.term.rows.length - 1]?.g || '';
        const screenDigest = effFrame.term.rows.slice(1, 22).map(r => (r && r.g) ? r.g.trimEnd() : '').join('|');
        const selKeySig = (terminal && terminal.selectedKey) ? terminal.selectedKey : '';
        const toolbarSig = `${inTermView ? 1 : 0}_${ui.overlay || 0}_${ui.awaiting_command ? 1 : 0}_${ui.more ? 1 : 0}_${curRealm}_${effLang}_${gMode}_${mrPending}_${selKeySig}_${row0}_${row23}_${screenDigest}`;
        if ((this && this._lastToolbarSig === toolbarSig) || _lastToolbarSig === toolbarSig) return;
        if (this && typeof this === 'object') this._lastToolbarSig = toolbarSig;
        _lastToolbarSig = toolbarSig;
        const hengLabel = (en, bilingual, jp) => {
            if (!isHeng || effLang === 'en') return en;
            if (effLang === 'jp') return jp || bilingual;
            return bilingual;
        };
        const hengTitle = (en, bilingual, jp) => {
            if (!isHeng || effLang === 'en') return en;
            if (effLang === 'jp') return jp || bilingual;
            return bilingual;
        };
        if (termTouchControls) termTouchControls.style.display = 'flex';
        // Camera Facing & Direction Highlight Sync
        const cameraYaw = (dungeon && dungeon.camera)
            ? -dungeon.camera.rotation.y
            : (dungeon ? (dungeon.facing * (Math.PI / 2)) : 0);
        let normYaw = (cameraYaw % (Math.PI * 2));
        if (normYaw < 0) normYaw += Math.PI * 2;
        let facingName = 'NORTH';
        let facingArrow = '▲';
        let fwdKey = 'up';
        if (normYaw >= Math.PI * 0.25 && normYaw < Math.PI * 0.75) {
            facingName = 'EAST';
            facingArrow = '▶';
            fwdKey = 'right';
        } else if (normYaw >= Math.PI * 0.75 && normYaw < Math.PI * 1.25) {
            facingName = 'SOUTH';
            facingArrow = '▼';
            fwdKey = 'down';
        } else if (normYaw >= Math.PI * 1.25 && normYaw < Math.PI * 1.75) {
            facingName = 'WEST';
            facingArrow = '◀';
            fwdKey = 'left';
        }
        terminal.setCameraFacing(cameraYaw);
        const model = (effFrame && effFrame._screenModel) || ((SC && SC.ScreenModel && typeof SC.ScreenModel.of === 'function')
            ? SC.ScreenModel.of(effFrame, curRealm, { decode: decodeHengbandText, lang: effLang, forceTerminal })
            : null);
        const isStore = Boolean(model && model.legacy && model.legacy.isStore);
        const isTargeting = Boolean(model && (model.mirror === 'direction' || (model.legacy && model.legacy.isTargeting)));
        terminal.setTargetingMode(isTargeting);
        if (termFacingBadge) {
            if (inPlay && !isStore) {
                termFacingBadge.style.display = 'inline-flex';
                termFacingBadge.textContent = `3D: ${facingName} (${facingArrow})`;
                termFacingBadge.title = `Your 3D camera is facing ${facingName}. In classic view, the golden cone shows this view direction.`;
            } else {
                termFacingBadge.style.display = 'none';
            }
        }
        if (termDpad) {
            const allDpad = termDpad.querySelectorAll('.term-dpad-btn');
            allDpad.forEach(b => b.classList.remove('fwd-highlight'));
            if (inPlay && !isStore) {
                const fwdBtn = termDpad.querySelector(`.term-dpad-btn[data-key="${fwdKey}"]`);
                if (fwdBtn) fwdBtn.classList.add('fwd-highlight');
            }
        }
        // Helper to populate letter ribbon
        const populateLetterRibbon = (rows, explicitLetters = null) => {
            if (!termLetterRibbon) return;
            if (skipScraping) {
                termLetterRibbon.style.display = 'none';
                termLetterRibbon.innerHTML = '';
                return;
            }
            let options = [];
            if (explicitLetters && Array.isArray(explicitLetters) && !rows) {
                options = explicitLetters.map(lt => ({ key: lt, display: lt === 'y' ? '[y] ✓ Yes' : (lt === 'n' ? '[n] ✕ No' : `[${lt}]`), label: null }));
            } else if (rows) {
                const seenKeys = new Set();
                if (explicitLetters && Array.isArray(explicitLetters)) {
                    for (const lt of explicitLetters) {
                        if (!seenKeys.has(lt)) {
                            seenKeys.add(lt);
                            options.push({ key: lt, display: lt === 'y' ? '[y] ✓ Yes' : (lt === 'n' ? '[n] ✕ No' : `[${lt}]`), label: null });
                        }
                    }
                }
                const isHengCur = isHeng;
                const suffixActionRe = /(?:^|\s{2,})(Inspect|Cast|Study|Browse|Aim|Zap|Use|Read|Quaff|Eat|Activate|Fire|Refill|Take off|Equip|Drop All|Drop|Sell|Pick up|Throw|Uninscribe|Inscribe|Unignore|Ignore)\s+\(([a-zA-Z\{\}])\)\s*$/g;
                const parsedPerRow = [];
                const leftKeys = new Set();
                const rightKeys = new Set();
                for (let r = 0; r < rows.length; r++) {
                    const rawLine = rows[r].g || '';
                    const line = isHengCur ? decodeHengbandText(rawLine) : rawLine;
                    if (isHengCur && (line.includes('選んで下さい') || line.includes('初期オプション設定') || line.includes('注意：'))) continue;
                    const regs = (SC && typeof SC.extractRowRegions === 'function') ? SC.extractRowRegions(line) : [];
                    for (const reg of regs) {
                        if (!reg || !reg.key) continue;
                        if (reg.startCol >= 16) rightKeys.add(reg.key);
                        else leftKeys.add(reg.key);
                        parsedPerRow.push({ reg, line });
                    }
                    suffixActionRe.lastIndex = 0;
                    let sm;
                    while ((sm = suffixActionRe.exec(line)) !== null) {
                        const actionLabel = (sm[1] || '').trim();
                        const actionKey = sm[2];
                        if (actionKey && actionLabel) {
                            parsedPerRow.push({ reg: { key: actionKey, label: actionLabel, startCol: sm.index, isSuffixAction: true }, line });
                        }
                    }
                }
                const fullLowerRibbon = rows.map(r => (isHengCur ? decodeHengbandText(r?.g || '') : (r?.g || ''))).join('\n').toLowerCase();
                let filterLeftBirthCol = false;
                if (!inPlay && rightKeys.size >= 2) {
                    for (const rk of rightKeys) {
                        if (leftKeys.has(rk)) { filterLeftBirthCol = true; break; }
                    }
                    if (!filterLeftBirthCol && /choose\s+(?:a|your)\s+class/.test(fullLowerRibbon)) filterLeftBirthCol = true;
                }
                for (const item of parsedPerRow) {
                    const reg = item.reg;
                    const key = reg.key;
                    if (filterLeftBirthCol && !reg.isSuffixAction && reg.startCol < 16) continue;
                    let label = reg.isSuffixAction ? reg.label : (reg.label || '').trim();
                    if (!reg.isSuffixAction) {
                        label = label.replace(/\s{2,}.*$/, '').replace(/\s+\d+(\.\d+)?\s*(lb|kg|g)$/i, '').replace(/[(\[\{]+$/, '').trim();
                        if (/^[A-Za-z0-9_-]{1,14}:\s+\S/.test(label)) {
                            label = label.replace(/^[A-Za-z0-9_-]{1,14}:\s+/, '').trim();
                        }
                    }
                    if (!label || label === '(nothing)' || label.includes('(nothing)') || label === 'なし') continue;
                    if (key && !seenKeys.has(key)) {
                        seenKeys.add(key);
                        if (reg.isSuffixAction) {
                            options.push({ key, display: `[${key}] ${label}`, label: null });
                        } else {
                            let display = `[${key}]`;
                            if (label) {
                                if (isHengCur && window.HengTranslate && typeof window.HengTranslate.translateName === 'function') {
                                    const trans = window.HengTranslate.translateName(label, 1, effLang);
                                    display = `[${key}] ${trans || label}`;
                                } else {
                                    display = `[${key}] ${label}`;
                                }
                            } else if (key === '*') {
                                display = (!isHengCur || effLang === 'en') ? `[*] Random` : (effLang === 'jp' ? `[*] ランダム` : `[*] ランダム (Random)`);
                            }
                            options.push({ key, display, label });
                        }
                    }
                }
                const screenText = (rawLine => decodeHengbandText(rawLine).toLowerCase())(rows.map(r => r.g || '').join('\n'));
                const row0Decoded = (rows[0] && rows[0].g) ? (isHengCur ? decodeHengbandText(rows[0].g) : rows[0].g).toLowerCase() : '';
                if (/\[y\/n\]|\(y\/n\)|\[ynq?\]|\(ynq?\)|\[ynaq\]/.test(row0Decoded) || (isHengCur && row0Decoded.includes('よろしいですか'))) {
                    options = [
                        { key: 'y', display: '[y] ✓ Yes', label: null },
                        { key: 'n', display: '[n] ✕ No', label: null }
                    ];
                } else if (/\[y\/n\]|\(y\/n\)|\[ynq?\]|\(ynq?\)|\[ynaq\]|drink from the fountain/.test(screenText) || (isHengCur && screenText.includes('よろしいですか'))) {
                    if (!seenKeys.has('n')) options.unshift({ key: 'n', display: '[n] ✕ No', label: null });
                    if (!seenKeys.has('y')) options.unshift({ key: 'y', display: '[y] ✓ Yes', label: null });
                } else if (screenText.includes('which stat do you want to raise') || screenText.includes('どの能力値を上げますか')) {
                    const statOpts = [
                        { key: 'a', display: '[a] Str', label: null },
                        { key: 'b', display: '[b] Int', label: null },
                        { key: 'c', display: '[c] Wis', label: null },
                        { key: 'd', display: '[d] Dex', label: null },
                        { key: 'e', display: '[e] Con', label: null },
                        { key: 'f', display: '[f] Chr', label: null }
                    ];
                    for (const so of statOpts) {
                        if (!seenKeys.has(so.key)) {
                            seenKeys.add(so.key);
                            options.push(so);
                        }
                    }
                }
                if (options.length === 0 && inPlay && effFrame) {
                    const row0Line = (rows[0] && rows[0].g) ? (isHengCur ? decodeHengbandText(rows[0].g) : rows[0].g) : '';
                    const rangeMatch = row0Line.match(/\b(?:Inven|Equip|Items?|[a-z]+):\s*([a-zA-Z])-([a-zA-Z])/i) || row0Line.match(/\(([a-zA-Z])-([a-zA-Z])[,\)]/);
                    const isEquipPrompt = /equip|take off|unwield|remove which|装備を外/i.test(row0Line);
                    const pool = isEquipPrompt
                        ? (Array.isArray(effFrame.equipment) ? effFrame.equipment : (effFrame.player && Array.isArray(effFrame.player.equipment) ? effFrame.player.equipment : []))
                        : (Array.isArray(effFrame.inventory) ? effFrame.inventory : (effFrame.player && Array.isArray(effFrame.player.inventory) ? effFrame.player.inventory : []));
                    if (pool.length > 0 && (rangeMatch || /which |book|spell|potion|scroll|food|item|wand|staff|rod|wield|wear|drop|study|browse|cast/i.test(row0Line))) {
                        const startChar = rangeMatch ? rangeMatch[1].charCodeAt(0) : 97;
                        const endChar = rangeMatch ? rangeMatch[2].charCodeAt(0) : 122;
                        pool.forEach((it, idx) => {
                            if (!it) return;
                            const lt = it.letter || String.fromCharCode(97 + idx);
                            const code = lt.charCodeAt(0);
                            if (code < startChar || code > endChar) return;
                            const lbl = (it.name || it.dname || it.label || '').trim();
                            if (!lbl || seenKeys.has(lt)) return;
                            seenKeys.add(lt);
                            options.push({ key: lt, display: `[${lt}] ${lbl}`, label: lbl });
                        });
                    }
                }
            }
            const curHeadSig = `${rows && rows[0] ? (rows[0].g || '') : ''}|${rows && rows[1] ? (rows[1].g || '') : ''}`;
            if (curHeadSig !== lastPopulatedScreenHead && terminal && terminal.selectedKey) {
                terminal.selectedKey = null;
            }
            lastPopulatedScreenHead = curHeadSig;
            const letterKey = options.map(o => o.key + ':' + o.display + ':' + (o.label || '')).join(',');
            if (letterKey === lastPopulatedLetters) {
                termLetterRibbon.style.display = options.length > 0 ? 'flex' : 'none';
                if (terminal && typeof terminal.syncRibbonSelection === 'function') terminal.syncRibbonSelection();
                return;
            }
            lastPopulatedLetters = letterKey;
            if (options.length > 0) {
                termLetterRibbon.style.display = 'flex';
                termLetterRibbon.innerHTML = options.map(opt => {
                    let iconHtml = '';
                    if (inPlay && opt.label && typeof window.getShockboltSpriteCss === 'function') {
                        const iconStyle = window.getShockboltSpriteCss('item', opt.label, null, 22);
                        if (iconStyle) iconHtml = `<span class="sb-sprite-icon" style="${iconStyle}"></span> `;
                    }
                    return `<button type="button" class="term-letter-btn" data-key="${escapeHtml(opt.key)}">${iconHtml}${escapeHtml(opt.display)}</button>`;
                }).join('');
                if (terminal && typeof terminal.syncRibbonSelection === 'function') terminal.syncRibbonSelection();
            } else {
                termLetterRibbon.style.display = 'none';
                termLetterRibbon.innerHTML = '';
            }
        };
        const grimoireContainer = document.getElementById('grimoire-deck-container');
        renderTerminalMirrors(model, {
            terminalTitle, termFacingBadge, termAdvanceBtn, termEscapeBtn, termExitMenuBtn,
            termRerollBtn, termTouchControls, termCtxActions, termLetterRibbon, birthNameBar,
            birthNameInput, termDpad, effFrame, curRealm, isHeng, effLang, inPlay,
            hengLabel, hengTitle, populateLetterRibbon, setCtxActions, renderCtxButtons
        });
        // Grimoire Deck Rendering (Short-circuit when skipScraping; in classic mode sync toggle button without scraping items)
        if (grimoireContainer && window.RealmGrimoireDeck) {
            if (skipScraping) {
                if (typeof window.RealmGrimoireDeck.hide === 'function') {
                    window.RealmGrimoireDeck.hide(grimoireContainer);
                    const gToggleBtn = document.getElementById('btn-term-grimoire-toggle');
                    if (gToggleBtn) gToggleBtn.style.display = 'none';
                }
            } else if (typeof window.RealmGrimoireDeck.render === 'function') {
                const gClassifier = (model && model.legacy) || ((SC && typeof SC.classify === 'function')
                    ? SC.classify(effFrame, curRealm, { decode: decodeHengbandText })
                    : {});
                const gSubmenu = (SC && typeof SC.detectRealmSubmenu === 'function')
                    ? SC.detectRealmSubmenu(effFrame, curRealm, decodeHengbandText)
                    : {};
                const gItems = (gMode === 'classic') ? [] : (
                    (gSubmenu && gSubmenu.isSilqAbilityTree && Array.isArray(gSubmenu.multiColumnItems))
                        ? (gSubmenu.isSilqAbilityMenu1 ? [] : gSubmenu.multiColumnItems)
                        : ((model && model.regions && model.regions.length) ? model.regions :
                            ((SC && typeof SC.extractMultiColumnItems === 'function' && effFrame.term && Array.isArray(effFrame.term.rows))
                            ? SC.extractMultiColumnItems(effFrame.term.rows, isHeng, decodeHengbandText)
                            : []))
                );
                if (window.RealmCartridge && typeof window.RealmCartridge.applyThemeTokens === 'function') {
                    window.RealmCartridge.applyThemeTokens(curRealm, document);
                }
                if (!window._cachedEquippedByCategory) window._cachedEquippedByCategory = {};
                const nextEq = Object.assign({}, window._cachedEquippedByCategory[curRealm] || {});
                if (Array.isArray(effFrame?.player?.equipment) && typeof window.RealmGrimoireDeck.classifyItemCategory === 'function') {
                    effFrame.player.equipment.forEach((eqIt) => {
                        const d = String(eqIt?.desc || eqIt?.name || eqIt?.dname || eqIt?.label || '');
                        if (!d) return;
                        const c = window.RealmGrimoireDeck.classifyItemCategory(d);
                        if (c && c.category) nextEq[c.category] = d;
                        const sub = window.ItemSheet?.resolveEquipSlotCategory?.(eqIt, d, curRealm);
                        if (sub) nextEq[sub] = d;
                    });
                }
                const isEqList = Boolean(gClassifier.isEquipScreen || (gClassifier.mode === 'item-list' && gClassifier.listKind === 'equip'));
                if (isEqList && typeof window.RealmGrimoireDeck.classifyItemCategory === 'function' && Array.isArray(gItems) && gItems.length > 0) {
                    gItems.forEach((it) => {
                        const d = String(it.desc || it.rawLabel || it.label || it.name || '');
                        const c = window.RealmGrimoireDeck.classifyItemCategory(d);
                        if (c && c.category) nextEq[c.category] = d;
                        const sub = window.ItemSheet?.resolveEquipSlotCategory?.(it, d, curRealm);
                        if (sub) nextEq[sub] = d;
                    });
                }
                window._cachedEquippedByCategory[curRealm] = nextEq;
                const pVitals = (effFrame && effFrame.player) ? {
                    hp: effFrame.player.hp,
                    maxHp: effFrame.player.hp_max || effFrame.player.mhp || 100,
                    sp: effFrame.player.sp ?? effFrame.player.csp,
                    maxSp: effFrame.player.sp_max ?? effFrame.player.max_sp ?? effFrame.player.msp,
                    au: effFrame.player.au ?? effFrame.player.gold,
                    statusText: Array.isArray(effFrame.player.statuses) ? effFrame.player.statuses.map(s => (s && s.name) || s || '').join(' ') : ''
                } : {};
                window.RealmGrimoireDeck.render(grimoireContainer, {
                    frame: effFrame,
                    enableBirthWizard: false,
                    promptText: (effFrame.term && effFrame.term.rows && effFrame.term.rows[0] && effFrame.term.rows[0].g) ? decodeHengbandText(effFrame.term.rows[0].g).trim() : '',
                    realm: curRealm,
                    lang: isHeng ? langMode : 'en',
                    classifier: gClassifier,
                    submenu: gSubmenu,
                    items: gItems,
                    vitals: pVitals,
                    equippedByCategory: window._cachedEquippedByCategory[curRealm] || {},
                    onAction: (act) => {
                        if (!act) return;
                        if (audio && typeof audio.unlock === 'function') audio.unlock();
                        if (audio && typeof audio.playParchmentTurn === 'function') {
                            audio.playParchmentTurn();
                        } else if (audio && typeof audio.playMenuNav === 'function') {
                            audio.playMenuNav();
                        }
                        if (act.type === 'toggle-mode') {
                            updateTerminalToolbar(effFrame);
                            return;
                        }
                        if (act.type === 'switch-view' && act.key) {
                            network.sendKey(act.key === '|' ? '|' : (act.key === 'Q' ? 'Q' : '/'));
                            return;
                        }
                        if (act.type === 'raw-key' && act.key) {
                            network.sendKey(act.key);
                            return;
                        }
                        if (act.type === 'extended-cmd' && (act.verb || act.key)) {
                            const extCmd = String(act.verb || act.key).trim();
                            if (curRealm === 'nethack' && extCmd.startsWith('#')) {
                                network.sendKey(extCmd);
                            } else if (typeof network.sendCommand === 'function') {
                                network.sendCommand(`keys ${extCmd}`);
                            } else {
                                network.sendKey(extCmd);
                            }
                            return;
                        }
                        if (act.type === 'bind-quick-slot') {
                            let boundToast = false;
                            let boundRes = null;
                            if (input && input.quickActions && typeof input.quickActions.bindFromGrimoire === 'function') {
                                boundRes = input.quickActions.bindFromGrimoire(act, effFrame, curRealm, typeof showRealmToast === 'function' ? showRealmToast : null);
                                boundToast = true;
                            }
                            if (window.ScreenModalCoordinator) {
                                const targetSlot = (boundRes && typeof boundRes.slotIdx === 'number') ? (boundRes.slotIdx + 1) : (act.slot || 1);
                                const bound = window.ScreenModalCoordinator.bindQuickSlot(curRealm, targetSlot, {
                                    key: act.key, verb: act.verb, name: act.name, category: act.category, icon: act.icon
                                });
                                if (input && input.quickActions && !boundToast) {
                                    window.ScreenModalCoordinator.syncWithQuickActions(curRealm, input.quickActions);
                                }
                                if (bound && !boundToast && typeof showRealmToast === 'function') {
                                    showRealmToast(`⚡ Bound ${bound.name} (${bound.key}) to Quick Slot ${targetSlot} (${bound.inscriptionTag})`);
                                }
                            }
                            return;
                        }
                        if (act.type === 'pillar-step') {
                            if (Number.isFinite(act.pillarIndex) && act.pillarIndex >= 0 && act.pillarIndex < 8) {
                                network.sendKey(String.fromCharCode(97 + act.pillarIndex));
                            } else {
                                network.sendKey('right');
                            }
                            return;
                        }
                        if ((act.type === 'item-primary' || act.type === 'item-verb') && act.key) {
                            if (act.verb === '__silq_gain__') {
                                network.sendKey(act.key);
                                network.sendKey('enter');
                                return;
                            }
                            if (act.verb === '__silq_select__' || (gSubmenu && (gSubmenu.isSilqAbilityTree || gSubmenu.isSilqSmithing))) {
                                network.sendKey(act.key);
                                return;
                            }
                            const hasActiveVerbPrompt = Boolean(gClassifier.verbPrompt || gClassifier.isItemTargetPrompt || gClassifier.isSpellPowerChoice);
                            if (hasActiveVerbPrompt && (!act.verb || act.type === 'item-primary')) {
                                network.sendKey(act.key);
                                return;
                            }
                            if (act.verb) {
                                const isStoreMenu = Boolean(gClassifier.isStore || gClassifier.isStoreScreen);
                                if (isStoreMenu) {
                                    if (act.verb === 'p' || act.verb === 'g') {
                                        if (dispatcher && typeof dispatcher.run === 'function') {
                                            dispatcher.run({ verb: 'store_buy', buyCmd: act.verb, item: act.key, qty: 1 });
                                        } else {
                                            network.sendKey(act.verb);
                                            network.sendKey(act.key);
                                        }
                                    } else {
                                        network.sendKey(act.verb);
                                        network.sendKey(act.key);
                                    }
                                    return;
                                }
                                if (window.MenuRouter && typeof window.MenuRouter.route === 'function' && typeof window.MenuRouter.chooseVerb === 'function' && curRealm !== 'nethack') {
                                    if (typeof window.MenuRouter.clearPending === 'function') window.MenuRouter.clearPending();
                                    if (window.MenuRouter.route(act.key, effFrame, curRealm)) {
                                        window.MenuRouter.chooseVerb(act.verb);
                                        updateTerminalToolbar(effFrame);
                                        if (effFrame.term) terminal.render(effFrame.term);
                                        return;
                                    }
                                }
                                if (window.MenuRouter && typeof window.MenuRouter.buildInventoryVerbSequence === 'function') {
                                    const isInvenOrEquip = Boolean(
                                        gClassifier.isInventoryScreen ||
                                        gClassifier.isEquipScreen ||
                                        (gClassifier.mode === 'item-list' && (gClassifier.listKind === 'inven' || gClassifier.listKind === 'equip'))
                                    );
                                    const fromPassiveAngband = (curRealm === 'angband' || curRealm === 'dcss' || curRealm === 'brogue' || curRealm === 'rogue' || curRealm === 'ryod') && !gClassifier.verbPrompt && isInvenOrEquip;
                                    const fromPassiveFcb = (curRealm === 'frogcomposband') && !gClassifier.verbPrompt && isInvenOrEquip;
                                    const fromPassiveNethack = (curRealm === 'nethack') && !gClassifier.verbPrompt && isInvenOrEquip;
                                    const seq = window.MenuRouter.buildInventoryVerbSequence(act.verb, act.key, {
                                        realm: curRealm,
                                        fromPassiveAngbandList: fromPassiveAngband,
                                        fromPassiveFcbList: fromPassiveFcb,
                                        fromPassiveNethackList: fromPassiveNethack
                                    });
                                    if (seq.length > 0) {
                                        const normSeq = seq.map(k => k === 'Escape' ? 'escape' : k);
                                        if (normSeq.length > 1 && dispatcher && typeof dispatcher.run === 'function') dispatcher.run({ sequence: normSeq });
                                        else normSeq.forEach(k => network.sendKey(k));
                                        return;
                                    }
                                }
                                if (window.ScreenModalCoordinator && typeof window.ScreenModalCoordinator.buildCommandTransaction === 'function') {
                                    const tx = window.ScreenModalCoordinator.buildCommandTransaction(
                                        { verbKey: act.verb, slotKey: act.key, category: act.category },
                                        gClassifier,
                                        curRealm
                                    );
                                    if (tx && Array.isArray(tx.steps) && tx.steps.length > 0) {
                                        const normSteps = tx.steps.map(k => k === '\x1b' ? 'escape' : k);
                                        if (normSteps.length > 1 && dispatcher && typeof dispatcher.run === 'function') dispatcher.run({ sequence: normSteps });
                                        else normSteps.forEach(k => network.sendKey(k));
                                        return;
                                    }
                                }
                            }
                            if (window.MenuRouter && typeof window.MenuRouter.route === 'function') {
                                if (window.MenuRouter.route(act.key, effFrame, curRealm)) {
                                    updateTerminalToolbar(effFrame);
                                    if (effFrame.term) terminal.render(effFrame.term);
                                    return;
                                }
                            }
                            network.sendKey(act.key);
                        }
                    }
                });
            }
        }
        if (terminal && typeof terminal.resize === 'function' && !terminalContainer.classList.contains('hidden')) {
            terminal.resize();
        }
    }
    if (window.__app) {
        Object.assign(window.__app, {
            updateTerminalChoices,
            updateTerminalToolbar,
            needsTerminal,
            updateViewMode,
            setForceTerminal,
            toggleTerminalView,
            confirmHeroBirth,
            rerollHero,
            startCustomHeroCreation,
            switchRealmAndReroll,
            cancelQuickBirth,
            returnToMainMenu,
            reloadLastSave,
            exportCurrentSaveBackup: downloadCurrentSave,
            isBirthReviewActive: () => birthReviewActive,
            getAppState: () => appState,
            setAppState: (s) => { appState = s; },
            getLastFrame: () => lastFrame,
            getActiveRealm,
            getCommandPaletteCommands,
            showToast: showRealmToast,
            showUpdateToast,
            getShockboltSpriteStyle: (item) => {
                if (!item || !dungeon || typeof dungeon.resolveItemAtlasEntry !== 'function') return null;
                const entry = dungeon.resolveItemAtlasEntry(item.name || item.text || '', item.char || item.glyph || '');
                if (!entry || !Array.isArray(entry.uv) || entry.uv.length < 4) return null;
                const [u0, v0, u1, v1] = entry.uv;
                const col = Math.round(u0 * 32);
                const row = Math.round((1.0 - v1) * 32);
                return `background-image:url('/assets/sprites/items/item_atlas.webp');background-size:704px 704px;background-position:-${col * 22}px -${row * 22}px;`;
            }
        });
    }
    const _wMcp = (typeof navigator !== 'undefined' && navigator.modelContext) || (typeof document !== 'undefined' && document.modelContext);
    if (_wMcp && typeof _wMcp.registerTool === 'function') {
        try {
            _wMcp.registerTool({ name: 'angband3d_get_hud_state', description: 'Read current realm, appState, and HUD vitals', inputSchema: { type: 'object', properties: {} }, execute: async () => ({ realm: getActiveRealm(), appState, hp: lastFrame?.player?.hp, depth: lastFrame?.player?.depth }) });
            _wMcp.registerTool({ name: 'angband3d_list_realms', description: 'List playable roguelike realms on Angband 3D', inputSchema: { type: 'object', properties: {} }, execute: async () => ({ realms: ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'] }) });
        } catch (_) {}
    }
    // View routing (AGENTS.md §3.3). Logic lives in screen-context.js needsTerminal (verbatim move, WS2);
    // app state is passed explicitly so the classifier stays pure and testable in Node.
    function needsTerminal(frame) {
        if (!frame) return true;
        if (!frame.player) return true;
        if (frame.phase && frame.phase !== 'play') return true;
        const fRealm = String(frame.realm || activeRealm || 'angband').toLowerCase();
        const isCEngine = fRealm === 'angband' || fRealm === 'silq' || fRealm === 'frogcomposband' || fRealm === 'hengband';
        const isDead = Boolean(frame.player.dead || (frame.player.hp !== undefined && (isCEngine ? (frame.player.hp < 0) : (frame.player.hp <= 0)) && frame.player.hp_max > 0));
        if (isDead) return false;
        const isVictory = Boolean(frame.victory || frame.player.winner || frame.player.total_winner);
        if (isVictory) return false;
        if (window.MenuRouter && typeof window.MenuRouter.getPending === 'function' && window.MenuRouter.getPending()) {
            return true;
        }
        const mirror3dEnabled = !(typeof window !== 'undefined' && window.YASD_FLAGS && window.YASD_FLAGS.PROMPT_MIRROR_3D === false) && !forceTerminal;
        return SC.needsTerminal(frame, { forceTerminal, decode: decodeHengbandText, mirror3d: mirror3dEnabled, hasBridgeSpells: Boolean(lastSpells && lastSpells.length > 0) });
    }
    function updateViewMode(frame) {
        // # ROOT-CAUSE: Hide in-game HUD overlays and 1st-person viewmodel weapons whenever appState !== 'game' so splash/menu 3D sanctuary stays clean.
        if (appState !== 'game') {
            terminalContainer.classList.add('hidden');
            terminalContainer.classList.remove('in-game-modal');
            document.body.classList.remove('terminal-mode-active', 'terminal-active', 'grimoire-primary-open');
            const eipMenu = document.getElementById('entity-inspect-popover');
            if (eipMenu) {
                if (typeof eipMenu.hidePopover === 'function') { try { eipMenu.hidePopover(); } catch (_) {} }
                eipMenu.classList.add('hidden');
            }
            const hudOverlay = document.getElementById('hud-overlay');
            const topRightBar = document.getElementById('top-right-bar');
            const minimapContainer = document.getElementById('minimap-container');
            const messageFeedWindow = document.getElementById('message-feed-window');
            const topMessageBanner = document.getElementById('top-message-banner');
            const touchControls = document.getElementById('touch-controls');
            [hudOverlay, topRightBar, minimapContainer, messageFeedWindow, topMessageBanner, touchControls].forEach(el => { if (el) el.style.display = 'none'; });
            if (dungeon && dungeon.viewmodelGroup) dungeon.viewmodelGroup.visible = false;
            input.setTerminalMode(false);
            return;
        }
        if (dungeon && dungeon.viewmodelGroup) dungeon.viewmodelGroup.visible = true;
        if (dungeon && dungeon.terrainLabelsGroup) dungeon.terrainLabelsGroup.visible = true;
        const currentFrame = frame || lastFrame;
        const needsTerm = needsTerminal(currentFrame);
        const hudOverlay = document.getElementById('hud-overlay');
        const minimapContainer = document.getElementById('minimap-container');
        const messageFeedWindow = document.getElementById('message-feed-window');
        const topMessageBanner = document.getElementById('top-message-banner');
        const touchControls = document.getElementById('touch-controls');
        const btnToggleMsg = document.getElementById('btn-toggle-msg-feed');
        const btnToggleMap = document.getElementById('btn-toggle-minimap');
        const btnToggleDpad = document.getElementById('btn-toggle-dpad');
        const btnToggleChronicle = document.getElementById('btn-toggle-chronicle');
        let playerFeat = 0;
        if (currentFrame && currentFrame.map && currentFrame.map.rows && currentFrame.player) {
            const py = currentFrame.player.y;
            const px = currentFrame.player.x;
            if (currentFrame.map.rows[py] && currentFrame.map.rows[py].f) {
                playerFeat = parseInt(currentFrame.map.rows[py].f.substring(px * 2, px * 2 + 2), 16) || 0;
            }
        }
        const isHengFrame = Boolean((currentFrame && currentFrame.realm === 'hengband') || (window.__app && typeof window.__app.getActiveRealm === 'function' && window.__app.getActiveRealm() === 'hengband'));
        const isStoreFeat = (playerFeat >= 7 && playerFeat <= 14) || (playerFeat >= 0x20 && playerFeat <= 0x28) || (isHengFrame && playerFeat === 4);
        const inStore = isStoreFeat && Boolean(currentFrame && currentFrame.ui && currentFrame.ui.overlay > 0);
        const sanctumMerchantOwnsStore = Boolean(
            !forceTerminal && inStore &&
            !(window.YASD_FLAGS && (window.YASD_FLAGS.SANCTUM_UI_V1 === false || window.YASD_FLAGS.MERCHANT_OVERLAY_3D === false)) &&
            window.MerchantOverlay3D && typeof window.MerchantOverlay3D.isStoreFrame === 'function' && window.MerchantOverlay3D.isStoreFrame(currentFrame)
        );
        if (needsTerm && !sanctumMerchantOwnsStore) {
            wasInStore = inStore;
            const isInGameModal = Boolean(currentFrame && currentFrame.phase === 'play' && !forceTerminal);
            if (terminalContainer.classList.contains('hidden')) hideQuickVolumePopover();
            terminalContainer.classList.remove('hidden');
            terminalContainer.classList.toggle('in-game-modal', isInGameModal);
            document.body.classList.add('terminal-mode-active', 'terminal-active');
            const rtc = document.getElementById('reticle-target-card');
            if (rtc) { rtc.style.display = 'none'; rtc.classList.add('hidden'); }
            const cap = document.getElementById('cursor-action-pill');
            if (cap) cap.classList.add('hidden');
            const eip = document.getElementById('entity-inspect-popover');
            if (eip) {
                if (typeof eip.hidePopover === 'function') { try { eip.hidePopover(); } catch (_) {} }
                eip.classList.add('hidden');
                eip.style.display = '';
            }
            const amp = document.getElementById('action-more-popover');
            if (amp) amp.classList.remove('is-open');
            const qsp = document.getElementById('quick-slot-popover');
            if (qsp) qsp.classList.remove('is-open');
            const cw = document.getElementById('chronicle-window');
            if (cw && cw.classList.contains('active') && !cw.classList.contains('is-pinned')) {
                cw.classList.add('minimized');
                const expBtn = document.getElementById('btn-chronicle-expand');
                if (expBtn) { expBtn.textContent = '+'; expBtn.title = 'Restore Tome'; }
            }
            const topRightBar = document.getElementById('top-right-bar');
            if (hudOverlay) hudOverlay.style.display = isInGameModal ? 'flex' : 'none';
            [topRightBar, minimapContainer, messageFeedWindow, topMessageBanner, touchControls, btnToggleMsg, btnToggleMap, btnToggleDpad, btnToggleChronicle].forEach(el => { if (el) el.style.display = 'none'; });
            const globalAudioBarTerm = document.getElementById('global-audio-bar');
            if (globalAudioBarTerm) globalAudioBarTerm.style.display = 'none';
            input.setTerminalMode(true);
            updateTerminalToolbar(currentFrame);
            terminal.resize();
            if (currentFrame && currentFrame.term) {
                terminal.render(currentFrame.term);
            }
        } else {
            if (!terminalContainer.classList.contains('hidden') || document.body.classList.contains('terminal-mode-active')) hideQuickVolumePopover();
            terminalContainer.classList.add('hidden');
            terminalContainer.classList.remove('in-game-modal');
            document.body.classList.remove('terminal-mode-active', 'terminal-active', 'grimoire-primary-open');
            const globalAudioBarPlay = document.getElementById('global-audio-bar');
            if (globalAudioBarPlay) globalAudioBarPlay.style.display = 'none';
            const topRightBarPlay = document.getElementById('top-right-bar');
            if (topRightBarPlay) topRightBarPlay.style.display = 'flex';
            const gc = document.getElementById('grimoire-deck-container');
            if (gc && window.RealmGrimoireDeck && typeof window.RealmGrimoireDeck.hide === 'function') {
                window.RealmGrimoireDeck.hide(gc);
            }
            if (hudOverlay) hudOverlay.style.display = 'flex';
            // Respect user closed preference for minimap radar
            const showMinimap = !window.__minimapClosed;
            if (minimapContainer) minimapContainer.style.display = showMinimap ? 'flex' : 'none';
            // Respect user closed preference for message log
            const isPhone = window.DeviceProfile && window.DeviceProfile.getTier() === 'phone';
            if (messageFeedWindow) {
                if (isPhone) {
                    const isExpanded = messageFeedWindow.classList.contains('mobile-expanded') && !window.__messageLogClosed;
                    messageFeedWindow.style.display = isExpanded ? 'flex' : 'none';
                } else {
                    const showMsg = !window.__messageLogClosed;
                    messageFeedWindow.style.display = showMsg ? 'flex' : 'none';
                }
            }
            if (topMessageBanner) {
                topMessageBanner.style.display = 'flex';
                const isMobile = window.innerWidth <= 900 || window.innerHeight <= 500 || (window.DeviceProfile && window.DeviceProfile.getTier() !== 'desktop');
                const topRightBar = document.getElementById('top-right-bar');
                const barWidth = topRightBar ? (topRightBar.offsetWidth || 165) : 0;
                if (topRightBar && !isMobile && barWidth > 0 && barWidth < window.innerWidth * 0.65 && topMessageBanner.getBoundingClientRect().top < 24) {
                    topMessageBanner.style.paddingRight = `calc(${barWidth + 14}px + var(--safe-right))`;
                } else {
                    topMessageBanner.style.paddingRight = '';
                }
            }
            if (wasInStore && !inStore && currentFrame && currentFrame.phase === 'play') {
                if (dungeon && typeof dungeon.turn === 'function') {
                    // Turn 180 degrees so player faces out into the street instead of into the shop door
                    dungeon.turn(2);
                    if (typeof dungeon.snapCameraToDefault === 'function') {
                        dungeon.snapCameraToDefault();
                    }
                }
            }
            wasInStore = inStore;
            const showTouch = isDpadActiveNow();
            if (touchControls) touchControls.style.display = showTouch ? 'flex' : 'none';
            // Update top bar toggle indicators
            // # ROOT-CAUSE: Synchronize .is-panel-open and aria-pressed on #btn-toggle-msg-feed, #btn-toggle-minimap, and #btn-toggle-chronicle, and un-minimize #minimap-container if clicked while shaded.
            if (btnToggleMsg) {
                btnToggleMsg.style.display = 'inline-flex';
                const isMsgOpen = Boolean(messageFeedWindow && messageFeedWindow.style.display !== 'none');
                btnToggleMsg.classList.toggle('active', isMsgOpen);
                btnToggleMsg.classList.toggle('is-panel-open', isMsgOpen);
                btnToggleMsg.setAttribute('aria-pressed', isMsgOpen ? 'true' : 'false');
            }
            if (btnToggleMap) {
                btnToggleMap.style.display = 'inline-flex';
                const isMapOpen = Boolean(minimapContainer && minimapContainer.style.display !== 'none');
                btnToggleMap.classList.toggle('active', isMapOpen);
                btnToggleMap.classList.toggle('is-panel-open', isMapOpen);
                btnToggleMap.setAttribute('aria-pressed', isMapOpen ? 'true' : 'false');
            }
            const btnFooterDpad = document.getElementById('btn-footer-dpad');
            if (btnToggleDpad) {
                btnToggleDpad.style.display = 'inline-flex';
                btnToggleDpad.classList.toggle('active', Boolean(showTouch));
                btnToggleDpad.classList.toggle('panel-off', !showTouch);
                btnToggleDpad.setAttribute('aria-pressed', showTouch ? 'true' : 'false');
            }
            if (btnFooterDpad) {
                btnFooterDpad.classList.toggle('active', Boolean(showTouch));
                btnFooterDpad.setAttribute('aria-pressed', showTouch ? 'true' : 'false');
            }
            if (btnToggleChronicle && !isApk && !document.body.classList.contains('is-standalone')) {
                btnToggleChronicle.style.display = 'inline-flex';
                const isChronicleOpen = Boolean(window.chronicleManager && window.chronicleManager.visible);
                btnToggleChronicle.classList.toggle('active', isChronicleOpen);
                btnToggleChronicle.classList.toggle('is-panel-open', isChronicleOpen);
                btnToggleChronicle.setAttribute('aria-pressed', isChronicleOpen ? 'true' : 'false');
            }
            input.setTerminalMode(false);
        }
    }
    if (window.DeviceProfile) {
        window.DeviceProfile.addListener(() => {
            updateViewMode();
        });
    }
    // Minimap and Message Log Functional Toggles
    const btnToggleMap = document.getElementById('btn-toggle-minimap');
    const btnMinimapClose = document.getElementById('btn-minimap-close');
    const btnMapCloseBar = document.getElementById('btn-map-close-bar');
    if (btnToggleMap) {
        btnToggleMap.addEventListener('click', () => {
            const mmEl = document.getElementById('minimap-container');
            if (!window.__minimapClosed && mmEl && (mmEl.classList.contains('window-minimized') || mmEl.classList.contains('minimized'))) {
                mmEl.classList.remove('window-minimized', 'minimized');
                updateViewMode();
                return;
            }
            window.__minimapClosed = !window.__minimapClosed;
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            updateViewMode();
        });
    }
    if (btnMinimapClose) {
        btnMinimapClose.addEventListener('click', (e) => {
            e.stopPropagation();
            window.__minimapClosed = true;
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            updateViewMode();
        });
    }
    if (btnMapCloseBar) {
        btnMapCloseBar.addEventListener('click', (e) => {
            e.stopPropagation();
            window.__minimapClosed = true;
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            updateViewMode();
        });
    }
    const btnMapToggleCrt = document.getElementById('btn-map-toggle-crt');
    if (btnMapToggleCrt) {
        btnMapToggleCrt.addEventListener('click', (e) => {
            e.stopPropagation();
            if (audio) audio.playMenuNav();
            toggleTerminalView();
        });
    }
    function isFinePointerDesktopEnv() {
        const isHandheld = Boolean(window.DeviceProfile && typeof window.DeviceProfile.isHandheld === 'function' && window.DeviceProfile.isHandheld());
        const isFine = Boolean(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches);
        return !isHandheld && isFine;
    }
    function isDpadActiveNow() {
        if (isFinePointerDesktopEnv()) {
            return Boolean(window.__dpadUserVisible === true || (document.body && document.body.classList.contains('force-dpad-visible')));
        }
        return window.__dpadVisible !== undefined ? Boolean(window.__dpadVisible) : true;
    }
    function applyHudScaleSetting(rawVal, persist = false) {
        const parsed = parseFloat(rawVal);
        const clamped = Math.max(0.85, Math.min(1.25, Number.isFinite(parsed) ? Math.round(parsed * 20) / 20 : 1.0));
        if (document.documentElement && document.documentElement.style) {
            document.documentElement.style.setProperty('--hud-scale', String(clamped));
        }
        if (hud && typeof hud === 'object') hud._hudScale = clamped;
        const sliderEl = document.getElementById('hud-scale-range');
        if (sliderEl && document.activeElement !== sliderEl) sliderEl.value = String(clamped);
        const valEl = document.getElementById('hud-scale-val');
        if (valEl) valEl.textContent = `${Math.round(clamped * 100)}%`;
        if (persist) {
            try {
                localStorage.setItem('yasd_hud_scale', String(clamped));
                localStorage.setItem('angband3d_hud_scale', String(clamped));
            } catch (_) {}
        }
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                if (typeof window.__syncMsgDockBottom === 'function') window.__syncMsgDockBottom();
                if (typeof window.__clampFloatingWindows === 'function') window.__clampFloatingWindows();
            });
        }
        return clamped;
    }
    function syncHudScaleControl() {
        let saved = 1.0;
        try {
            const raw = localStorage.getItem('yasd_hud_scale') ?? localStorage.getItem('angband3d_hud_scale');
            if (raw !== null && raw !== '') saved = parseFloat(raw);
        } catch (_) {}
        return applyHudScaleSetting(saved, false);
    }
    syncHudScaleControl();
    const hudScaleRangeEl = document.getElementById('hud-scale-range');
    if (hudScaleRangeEl) {
        const onHudScaleInput = () => applyHudScaleSetting(hudScaleRangeEl.value, true);
        hudScaleRangeEl.addEventListener('input', onHudScaleInput);
        hudScaleRangeEl.addEventListener('change', onHudScaleInput);
    }

    const btnToggleDpad = document.getElementById('btn-toggle-dpad');
    const btnFooterDpad = document.getElementById('btn-footer-dpad');
    const handleDpadToggle = () => {
        const nextVisible = !isDpadActiveNow();
        window.__dpadVisible = nextVisible;
        window.__dpadUserVisible = nextVisible;
        if (document.body && document.body.classList) {
            document.body.classList.toggle('force-dpad-visible', nextVisible);
        }
        if (btnToggleDpad) {
            btnToggleDpad.classList.toggle('active', nextVisible);
            btnToggleDpad.classList.toggle('panel-off', !nextVisible);
            btnToggleDpad.setAttribute('aria-pressed', nextVisible ? 'true' : 'false');
        }
        if (btnFooterDpad) {
            btnFooterDpad.classList.toggle('active', nextVisible);
            btnFooterDpad.setAttribute('aria-pressed', nextVisible ? 'true' : 'false');
        }
        if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
        updateViewMode();
    };
    if (btnToggleDpad) btnToggleDpad.addEventListener('click', handleDpadToggle);
    if (btnFooterDpad) btnFooterDpad.addEventListener('click', handleDpadToggle);
    const btnDpadCloseSync = document.getElementById('btn-dpad-close');
    if (btnDpadCloseSync) {
        btnDpadCloseSync.addEventListener('click', () => {
            window.__dpadUserVisible = false;
            if (document.body && document.body.classList) document.body.classList.remove('force-dpad-visible');
            if (btnFooterDpad) {
                btnFooterDpad.classList.remove('active');
                btnFooterDpad.setAttribute('aria-pressed', 'false');
            }
        });
    }
    const btnGraphicsPreset = document.getElementById('btn-graphics-preset');
    if (btnGraphicsPreset) {
        const updateGfxPresetUI = (preset) => {
            const labelEl = btnGraphicsPreset.querySelector('.gfx-label');
            const iconEl = btnGraphicsPreset.querySelector('.gfx-icon');
            const p = preset || (window.GRAPHICS_CONFIG && window.GRAPHICS_CONFIG.preset) || 'ultra';
            const presetMap = {
                ultra: { label: 'GFX: Ultra', iconId: 'ico-spark', toast: '3D Graphics: Ultra Realism (Dynamic Shadows & Volumetrics)' },
                enhanced: { label: 'GFX: Enhanced', iconId: 'ico-sketch', toast: '3D Graphics: Enhanced (60FPS Smooth Shading & Normal Maps)' },
                classic: { label: 'GFX: Classic', iconId: 'ico-gamepad', toast: '3D Graphics: Classic (Retro Pixel / Fast Performance)' }
            };
            const info = presetMap[p] || presetMap.ultra;
            if (labelEl) labelEl.textContent = info.label;
            if (iconEl) {
                const useEl = typeof iconEl.querySelector === 'function' ? iconEl.querySelector('use') : null;
                if (useEl) useEl.setAttribute('href', `#${info.iconId}`);
                else iconEl.textContent = '';
            }
            return info;
        };
        const currentP = (window.GRAPHICS_CONFIG && window.GRAPHICS_CONFIG.preset) || 'ultra';
        updateGfxPresetUI(currentP);
        btnGraphicsPreset.addEventListener('click', (e) => {
            e.stopPropagation();
            const cur = (window.GRAPHICS_CONFIG && window.GRAPHICS_CONFIG.preset) || 'ultra';
            const order = ['ultra', 'enhanced', 'classic'];
            const nextIdx = (order.indexOf(cur) + 1) % order.length;
            const nextPreset = order[nextIdx];
            if (typeof window.setGraphicsPreset === 'function') {
                window.setGraphicsPreset(nextPreset);
            }
            const info = updateGfxPresetUI(nextPreset);
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            showRealmToast(info.toast);
        });
    }
    const btnToggleLang = document.getElementById('btn-toggle-lang');
    if (btnToggleLang) {
        btnToggleLang.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleLanguageMode();
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
        });
    }
    const btnPauseResetHud = document.getElementById('btn-pause-reset-hud');
    if (btnPauseResetHud) {
        btnPauseResetHud.addEventListener('click', (e) => {
            e.stopPropagation();
            window.__dpadUserVisible = false;
            if (document.body && document.body.classList) document.body.classList.remove('force-dpad-visible');
            if (hud && typeof hud.resetHudLayout === 'function') {
                hud.resetHudLayout();
            }
        });
    }
    const btnToggleMsg = document.getElementById('btn-toggle-msg-feed');
    const btnMsgClose = document.getElementById('btn-msg-close');
    const topMsgBanner = document.getElementById('top-message-banner');
    const msgFeedWin = document.getElementById('message-feed-window');
    if (btnToggleMsg) {
        btnToggleMsg.addEventListener('click', () => {
            const isPhone = window.DeviceProfile && window.DeviceProfile.getTier() === 'phone';
            if (isPhone) {
                if (msgFeedWin) {
                    msgFeedWin.classList.toggle('mobile-expanded');
                    window.__messageLogClosed = !msgFeedWin.classList.contains('mobile-expanded');
                }
            } else {
                window.__messageLogClosed = !window.__messageLogClosed;
            }
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            updateViewMode();
        });
    }
    if (btnMsgClose) {
        btnMsgClose.addEventListener('click', (e) => {
            e.stopPropagation();
            window.__messageLogClosed = true;
            if (msgFeedWin) msgFeedWin.classList.remove('mobile-expanded');
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            updateViewMode();
        });
    }
    // Top Message Banner Tap-to-Toggle Narrative Feed
    if (topMsgBanner && msgFeedWin) {
        topMsgBanner.addEventListener('click', () => {
            const isPhone = window.DeviceProfile && window.DeviceProfile.getTier() === 'phone';
            if (isPhone) {
                msgFeedWin.classList.toggle('mobile-expanded');
                window.__messageLogClosed = !msgFeedWin.classList.contains('mobile-expanded');
            } else {
                window.__messageLogClosed = !window.__messageLogClosed;
            }
            if (window.DeviceProfile && window.DeviceProfile.triggerHaptic) window.DeviceProfile.triggerHaptic('light');
            updateViewMode();
        });
    }
    const btnMsgClear = document.getElementById('btn-msg-clear');
    if (btnMsgClear && msgFeedWin) {
        btnMsgClear.addEventListener('click', () => {
            const isPhone = window.DeviceProfile && window.DeviceProfile.getTier() === 'phone';
            if (isPhone && msgFeedWin.classList.contains('mobile-expanded')) {
                msgFeedWin.classList.remove('mobile-expanded');
                window.__messageLogClosed = true;
                msgFeedWin.style.display = 'none';
            }
        });
    }
    // 2. Network Event Handlers
    function bindNetworkEventHandlers() {
        if (!network) return;
        // # ROOT-CAUSE: Keep #loading-overlay visible across network.onHello and quick-birth transitions until dungeon.awaitSceneAssetsReady(frame) has loaded and compiled 100% of active biome PBR maps, 4K sprite atlases, 3D monster/item GLBs, and player viewmodel weapons.
        network.onHello = (msg) => {
            if (window.__startWatchdog) {
                clearTimeout(window.__startWatchdog);
                window.__startWatchdog = null;
            }
            if (window.__localBootFallbackTimer) {
                clearTimeout(window.__localBootFallbackTimer);
                window.__localBootFallbackTimer = null;
            }
            console.log('[Angband3D] Engine session established:', msg.sessionId || 'local', 'Realm:', msg.realm || 'angband', 'Fallback:', !!msg.isFallback);
            stopQueueTipRotation();
            if (queueModal) {
                queueModal.classList.add('hidden');
            }
            setLoadingCurtain(true, 'Synchronizing Realm State & Preparing 3D Scene...', 26);
            const topBanner = document.getElementById('top-message-banner');
            if (topBanner && msg.resumed) {
                topBanner.classList.add('hidden');
            }
            // Strict Invariant: Under NO circumstances load the wrong realm or a fallback
            if (msg.isFallback || (activeRealm && msg.realm && msg.realm !== activeRealm)) {
                console.error(`[Angband3D] Strict Invariant Violation: Server returned realm "${msg.realm}" or fallback for requested "${activeRealm}". Aborting.`);
                setLoadingCurtain(false);
                if (network) network.disconnect();
                showRealmToast(`❌ Error: Realm "${activeRealm}" could not be loaded. Fallbacks are disabled.`);
                returnToMainMenu();
                return;
            }
            if (msg.realm && typeof setActiveRealm === 'function' && activeRealm !== msg.realm) {
                setActiveRealm(msg.realm);
            }
            if (msg.resumed && hud && typeof hud.setStatus === 'function') {
                hud.setStatus('⚡ Session Resumed');
            }
        };
        network.onQueue = (queueData) => {
            if (queueData.status === 'waiting') {
                setLoadingCurtain(false);
                if (queueModal) {
                    queueModal.classList.remove('hidden');
                    if (queuePosNum) queuePosNum.textContent = queueData.position;
                    if (queueTotalNum) queueTotalNum.textContent = `${queueData.totalInQueue} waiting`;
                    if (queueActiveCount) queueActiveCount.textContent = `${queueData.activeCount || queueData.maxCapacity || 50}`;
                }
                if (hud && typeof hud.setStatus === 'function') {
                    hud.setStatus(`In Queue [#${queueData.position}]`);
                }
                startQueueTipRotation();
            } else if (queueData.status === 'admitted') {
                stopQueueTipRotation();
                if (queueModal) queueModal.classList.add('hidden');
                setLoadingCurtain(true, 'Admitted to Realm • Spawning Engine...', 22);
                if (audio) audio.playStairs();
                if (hud && typeof hud.setStatus === 'function') {
                    hud.setStatus('Admitted • Spawning...');
                }
            }
        };
        network.onPing = (ms) => {
            hud.setPing(ms);
        };
        network.onOfflineCommand = (cmd) => {
            stepOfflineClientPrediction(cmd);
        };
        network.onSave = () => {
            const slot = network.currentSave || network.currentChar;
            if (slot && currentPhase === 'play') {
                if (snapshotIdleTimer) clearTimeout(snapshotIdleTimer);
                snapshotIdleTimer = setTimeout(() => {
                    snapshotIdleTimer = null;
                    lastClientSnapshotMs = Date.now();
                    snapshotClientSaveToIndexedDB(slot, activeRealm, { force: true });
                }, 4000);
            }
        };
        network.onCommands = (msg) => {
            if (typeof ActionCatalog !== 'undefined' && typeof ActionCatalog.ingestBridgeCommands === 'function') {
                ActionCatalog.ingestBridgeCommands(msg);
            }
        };
        network.onSpells = (msg) => {
            const list = Array.isArray(msg?.list) ? msg.list : (Array.isArray(msg?.spells) ? msg.spells : null);
            if (list) {
                lastSpells = list;
            }
        };
        network.onFrame = (frame) => {
            // # ROOT-CAUSE: Reject stray or background WebSocket frames whenever appState is not 'game' so the 3D Moonlit Sanctuary menu backdrop and menu audio are never overwritten by a previous session or Chronicle narration.
            if (appState !== 'game') {
                return;
            }
            if (window.__startWatchdog) {
                clearTimeout(window.__startWatchdog);
                window.__startWatchdog = null;
            }
            if (window.__localBootFallbackTimer) {
                clearTimeout(window.__localBootFallbackTimer);
                window.__localBootFallbackTimer = null;
            }
            if (frame && Array.isArray(frame.monsters) && frame.monsters.length > 0 && typeof localStorage !== 'undefined') {
                try {
                    if (!window.__bestiaryCodexSet) {
                        const rawCodex = localStorage.getItem('yasd3d_bestiary_codex_v1');
                        const parsedCodex = rawCodex ? JSON.parse(rawCodex) : [];
                        window.__bestiaryCodexSet = new Set(Array.isArray(parsedCodex) ? parsedCodex : []);
                    }
                    let codexDirty = false;
                    const rTag = String(frame.realm || activeRealm || 'angband').toLowerCase();
                    for (let mi = 0; mi < frame.monsters.length; mi++) {
                        const mName = frame.monsters[mi] && (frame.monsters[mi].race || frame.monsters[mi].name);
                        if (!mName) continue;
                        const entryKey = `${rTag}:${mName}`;
                        if (!window.__bestiaryCodexSet.has(entryKey) && window.__bestiaryCodexSet.size < 512) {
                            window.__bestiaryCodexSet.add(entryKey);
                            codexDirty = true;
                        }
                    }
                    if (codexDirty) {
                        localStorage.setItem('yasd3d_bestiary_codex_v1', JSON.stringify(Array.from(window.__bestiaryCodexSet)));
                    }
                } catch (_) {}
            }
            // Strict Invariant: Reject any frame that belongs to a different realm than active
            if (frame.realm && activeRealm && frame.realm !== activeRealm) {
                console.error(`[Angband3D] Strict Invariant Violation: Frame received for wrong realm "${frame.realm}" (expected "${activeRealm}"). Aborting.`);
                setLoadingCurtain(false);
                if (network) network.disconnect();
                showRealmToast(`❌ Error: Engine running wrong realm "${frame.realm}". Fallbacks are disabled.`);
                returnToMainMenu();
                return;
            }
            // STRICT ANTI-REROLL GUARD: Once a session has entered active play (hasEnteredPlay === true),
            // NEVER allow a mid-game reconnect to drop into character creation / re-roll (phase === 'setup')!
            if (hasEnteredPlay && frame.phase === 'setup') {
                quickBirthActive = false;
                birthConfirming = false;
                birthReviewActive = false;
                const slot = network.currentSave || network.currentChar;
                console.warn(`[Angband3D] Anti-Reroll Guard: Intercepted unexpected 'setup' frame during active play for slot "${slot}". Restoring client save...`);
                restoreClientSaveToServer(slot, activeRealm);
                return;
            }
            if (window.RealmFrameNormalizer && typeof window.RealmFrameNormalizer.normalizeFrame === 'function') {
                window.RealmFrameNormalizer.normalizeFrame(frame, activeRealm || frame.realm);
            }
            lastFrame = frame;
            window.__lastFrame = frame;
            if (window.__dungeonRenderer && window.__dungeonRenderer.userPitchOffset) {
                window.__dungeonRenderer.userPitchOffset = 0.0;
            }
            if (frame.realm) {
                window.activeRealm = frame.realm;
                window.__activeRealm = frame.realm;
            }
            const incomingRyod = (frame.ryodMeta && frame.ryodMeta.ryodHash)
                ? frame.ryodMeta
                : ((frame.ryodBlueprint && frame.ryodBlueprint.ryodHash) ? frame.ryodBlueprint : null);
            if (incomingRyod) {
                if (!window.__activeRyodBlueprint || window.__activeRyodBlueprint.ryodHash !== incomingRyod.ryodHash) {
                    window.__activeRyodBlueprint = Object.assign({}, window.__activeRyodBlueprint || {}, incomingRyod);
                    if (window.RyodForge && typeof window.RyodForge.applyBlueprintToRuntime === 'function') {
                        window.RyodForge.applyBlueprintToRuntime(window.__activeRyodBlueprint);
                    } else if (typeof window.updateRyodRealmMetadata === 'function') {
                        window.updateRyodRealmMetadata(window.__activeRyodBlueprint);
                    }
                }
            }
            if (window.__app) window.__app.lastFrame = frame;
            currentPhase = frame.phase || 'play';
            if (currentPhase !== 'play' || !frame?.map) {
                if (quickBirthActive || birthConfirming) {
                    setLoadingCurtain(true, 'Forging Hero & Entering Realm...', 32);
                    const setupSig = rawTermText(frame).replace(/\s+/g, '');
                    if (setupSig && setupSig !== lastSetupStallSig) {
                        lastSetupStallSig = setupSig;
                        quickBirthIdleNudges = 0;
                    }
                    armQuickBirthStallTimer();
                } else {
                    clearQuickBirthStallTimer();
                    if (currentPhase !== 'play') setLoadingCurtain(false);
                }
            } else {
                clearQuickBirthStallTimer();
            }
            let isFirstPlayTransition = false;
            let isDepthChangedTransition = false;
            if (currentPhase === 'play' && frame.player && !birthReviewActive && !birthConfirming && audio && typeof audio.updateContextualMusic === 'function') {
                audio.updateContextualMusic(frame, activeRealm);
                syncAudioUI();
            }
            if (currentPhase === 'play' && frame.map && frame.player) {
                const firstPlayTransition = !hasEnteredPlay;
                isFirstPlayTransition = firstPlayTransition;
                hasEnteredPlay = true;
                quickBirthActive = false;
                const curDepth = typeof frame.player.depth === 'number' ? frame.player.depth : 0;
                const depthChanged = lastSnapshotDepth !== null && curDepth !== lastSnapshotDepth;
                isDepthChangedTransition = depthChanged;
                lastSnapshotDepth = curDepth;
                const nowMs = Date.now();
                if (firstPlayTransition || depthChanged) {
                    lastClientSnapshotMs = nowMs;
                    const slot = network.currentSave || network.currentChar;
                    if (slot) {
                        if (snapshotIdleTimer) clearTimeout(snapshotIdleTimer);
                        snapshotIdleTimer = setTimeout(() => {
                            snapshotIdleTimer = null;
                            snapshotClientSaveToIndexedDB(slot, activeRealm, depthChanged ? { force: true } : null);
                        }, firstPlayTransition ? 2600 : 800);
                    }
                } else if (nowMs - lastClientSnapshotMs > 90000) {
                    const slot = network.currentSave || network.currentChar;
                    if (slot) {
                        if (snapshotIdleTimer) clearTimeout(snapshotIdleTimer);
                        snapshotIdleTimer = setTimeout(() => {
                            snapshotIdleTimer = null;
                            lastClientSnapshotMs = Date.now();
                            snapshotClientSaveToIndexedDB(slot, activeRealm);
                        }, 4500);
                    }
                }
            }
            // Synchronize active character name with network client so reconnections never default to 'Adventurer'
            if (frame.player && frame.player.name && frame.player.name !== 'PLAYER') {
                if (network.currentChar !== frame.player.name) {
                    network.currentChar = frame.player.name;
                    try {
                        localStorage.setItem('angband3d_session_char', frame.player.name);
                    } catch (_) {}
                }
            }
            // Automated quick-birth advancement
            if (quickBirthActive) {
                stepQuickBirth(frame);
            } else if (birthConfirming) {
                if (frame.phase === 'play' && frame.map && frame.player) {
                    const rawScreenText = rawTermText(frame);
                    if (/\|\s*>\s*(?:Song\/Special|Action|Item|Equi|Info|Save)/i.test(rawScreenText) || (frame.ui && frame.ui.overlay > 0)) {
                        network.sendKey('escape');
                    }
                    finalizeHeroBirth();
                } else {
                    const rawScreenText = rawTermText(frame);
                    const decodedScreenText = decodeHengbandText(rawScreenText);
                    const screenText = (rawScreenText + '\n' + decodedScreenText).toLowerCase();
                    const sig = rawScreenText.trim();
                    if (sig !== lastBirthConfirmSig) {
                        if (screenText.includes('編集モード') || screenText.includes('character background - edit mode')) {
                            lastBirthConfirmSig = sig;
                            network.sendKey('escape');
                        } else if ((frame.ui && frame.ui.more) || screenText.includes('-more-') || screenText.includes('-続く-') || screenText.includes('何かキーを押して') || screenText.includes('hit any key')) {
                            lastBirthConfirmSig = sig;
                            network.sendKey('space');
                        } else if (screenText.includes('[y/n]') || screenText.includes('(y/n)') ||
                            screenText.includes('are you sure') ||
                            screenText.includes('よろしいですか') || screenText.includes('冒険に出ますか') ||
                            screenText.includes('決定しますか') || screenText.includes('この数値に決定')) {
                            lastBirthConfirmSig = sig;
                            network.sendKey('y');
                        } else if (['enter a name for your character', 'character background', 'enter start game', 'start over, or enter to continue', "['q'uit, 's'tart over, or enter to continue]", 'into the vast and echoing gloom', 'down to the depths', 'down awful corridors', 'enter to continue', 'begin play', 'enter your starting stats', 'accept character', "'r'eroll", 'or enter to accept', 'quick-start', 'choose a weapon', '2nd realm', '名前を入力', '生い立ち', 'ゲーム開始', '能力値', '決定'].some(p => screenText.includes(p))) {
                            lastBirthConfirmSig = sig;
                            network.sendKey('enter');
                        }
                    }
                }
            } else if (frame.phase === 'play' && frame.map && frame.player) {
                // Whenever active play is reached with map and player, ensure birth review/setup terminal is closed
                // unless the player explicitly opened the terminal using the manual toggle
                if (!window.__manualTerminalOpen) {
                    if (forceTerminal || birthReviewActive || birthConfirming) {
                        finalizeHeroBirth();
                    }
                }
            } else if (frame.phase === 'setup' && !quickBirthActive) {
                if (birthReviewActive && window.BirthReview && typeof window.BirthReview.syncBanner === 'function') {
                    window.BirthReview.syncBanner(true, frame, activeRealm);
                }
                // During manual character creation or saved character loading:
                // NEVER auto-advance menu screens, stat rollers, birth options, name inputs, or review screens!
                const screenText = (frame.term && frame.term.rows ? frame.term.rows.map(r => r.g || '').join('\n') : '').toLowerCase();
                const isMenuOrInteractive = ['choose a', 'choose the', 'choose your', 'select a', 'selection', 'race', 'class', 'sex', 'personality', 'realm', 'house', 'options', 'allocate points', 'set minimum stats', 'roller', 'point-based', 'are you sure', '[y/n]', '(y/n)', 'name:', 'enter a name', "enter your player's name", 'character background', 'use as is', "'y': use", 'to start over', 'r to reroll', 'reroll', "'s' to start", 'accept character', "['r'eroll", 'or enter to accept', "['q'uit"].some(w => screenText.includes(w));
                if (!isMenuOrInteractive) {
                    // Only auto-advance non-interactive splash screens (like title poem or saved character press space to enter)
                    if (screenText.includes('into the vast and echoing gloom') || 
                        screenText.includes('depths they went alone') || 
                        screenText.includes('menace dark enshrined') ||
                        screenText.includes('when the world is old and the days of wonder') ||
                        screenText.includes('rephial.org') ||
                        screenText.includes('last battle be gathered') ||
                        (screenText.includes('press any key to continue') && !screenText.includes('character traits'))) {
                        network.sendKey('space');
                    }
                }
            }
            // Check if player died or took damage into critical HP range (never while regenerating/resting)
            if (frame.player && frame.player.dead) {
                if (!window.__deathBellPlayedForLife) {
                    window.__deathBellPlayedForLife = true;
                    if (audio) audio.playDeathBell();
                }
                window.__lastWarningHp = null;
            } else if (frame.player && frame.player.hp !== undefined && frame.player.hp_max) {
                window.__deathBellPlayedForLife = false;
                const prevWarnHp = typeof window.__lastWarningHp === 'number' ? window.__lastWarningHp : frame.player.hp;
                if (frame.player.hp < prevWarnHp && (frame.player.hp / frame.player.hp_max <= 0.25)) {
                    if (audio) audio.playLowHpWarning();
                }
                window.__lastWarningHp = frame.player.hp;
            }
            // MenuRouter & CommandDispatcher advance pending plans before view mode is evaluated
            const realmForRouter = (typeof getActiveRealm === 'function' ? getActiveRealm() : activeRealm) || (frame && frame.realm) || 'angband';
            const mirror3dEnabled = !(typeof window !== 'undefined' && window.YASD_FLAGS && window.YASD_FLAGS.PROMPT_MIRROR_3D === false) && !forceTerminal;
            lastScreenModel = (SC && SC.ScreenModel && typeof SC.ScreenModel.of === 'function')
                ? SC.ScreenModel.of(frame, realmForRouter, { lang: window.__langMode || 'en', decode: decodeHengbandText, forceTerminal, mirror3d: mirror3dEnabled, hasBridgeSpells: Boolean(lastSpells && lastSpells.length > 0) })
                : null;
            if (frame && typeof frame === 'object') {
                frame._screenModel = lastScreenModel;
            }
            if (dispatcher && typeof dispatcher.onFrame === 'function') {
                try { dispatcher.onFrame(frame); } catch (err) { console.error('[Dispatcher Error]', err); }
            }
            if (input && input.quickActions && typeof input.quickActions.onFrame === 'function') {
                try { input.quickActions.onFrame(frame); } catch (err) { console.error('[QuickActions Error]', err); }
            }
            if (window.MenuRouter && typeof window.MenuRouter.onFrame === 'function') {
                try {
                    window.MenuRouter.onFrame(frame, realmForRouter);
                } catch (err) {
                    console.error('[MenuRouter Error]', err);
                }
            }
            if (window.SanctumUI && typeof window.SanctumUI.isOpen === 'function' && window.SanctumUI.isOpen()) {
                try { window.SanctumUI.refresh(frame, realmForRouter); } catch (_) {}
            }
            // Update View Mode Visibility first so layouts and modes are synced
            updateViewMode(frame);
            // Update Smart Contextual Controls (D-Pad Center Action, Staircase, Doors, Auto-Nav)
            if (input && input.updateContextualControls) {
                try {
                    input.updateContextualControls(frame);
                } catch (err) {
                    console.error('[InputContext Error]', err);
                }
            }
            // Render Terminal if active or in setup phase
            const needsTerm = needsTerminal(frame) || forceTerminal;
            const dispExecuting = Boolean(dispatcher && (dispatcher.state === 'Running' || dispatcher.state === 'Awaiting' || dispatcher.state === 'Unwinding'));
            if (promptMirror && typeof promptMirror.render === 'function') {
                try {
                    const sanctumStoreOn = Boolean(!(window.YASD_FLAGS && window.YASD_FLAGS.SANCTUM_UI_V1 === false) && ((window.SanctumMerchant && typeof window.SanctumMerchant.isOpen === 'function' && window.SanctumMerchant.isOpen()) || (window.MerchantOverlay3D && typeof window.MerchantOverlay3D.isStoreFrame === 'function' && window.MerchantOverlay3D.isStoreFrame(frame))));
                    const sanctumUiOn = Boolean(window.SanctumUI && typeof window.SanctumUI.isOpen === 'function' && window.SanctumUI.isOpen());
                    const mirrorModel = (!dispExecuting && !needsTerm && !sanctumStoreOn && !sanctumUiOn && currentPhase === 'play' && !(lastScreenModel && lastScreenModel.mirror === 'direction'))
                        ? lastScreenModel
                        : null;
                    promptMirror.render(frame, mirrorModel, realmForRouter, { sendKey: (k) => network && network.sendKey(k), onToggleCrt: () => toggleTerminalView() });
                } catch (err) {
                    console.error('[PromptMirror Error]', err);
                }
            }
            if (frame.term && (needsTerm || currentPhase !== 'play')) {
                terminal.render(frame.term);
            }
            // Render 3D Dungeon World whenever in play phase with valid map (gated by Loading Curtain ONLY on initial play entry and between-levels depth transitions)
            if (currentPhase === 'play' && frame.map && frame.player) {
                // # ROOT-CAUSE: Do not re-trigger or cancel an in-flight sceneAssetGateSeq when subsequent startup frames (-more- auto-ack, status ticks) arrive while #loading-overlay is visible; defer Chronicle narration until setLoadingCurtain(false).
                const curtainCurrentlyVisible = Boolean(loadingOverlay && !loadingOverlay.classList.contains('hidden'));
                const needsAssetGate = Boolean(
                    dungeon &&
                    typeof dungeon.awaitSceneAssetsReady === 'function' &&
                    (isFirstPlayTransition || isDepthChangedTransition || (curtainCurrentlyVisible && !sceneAssetGateInFlight))
                );
                if (needsAssetGate) {
                    clearSceneAssetGateState();
                    let gateSettled = false;
                    let gateAssetsReady = false;
                    const gateToken = ++sceneAssetGateSeq;
                    sceneAssetGateInFlight = true;
                    window.gameSceneAssetsLoading = true;
                    const newDepthNum = Number(frame.player.depth || 0);
                    const initialStageLabel = isDepthChangedTransition
                        ? (newDepthNum === 0
                            ? 'Returning to Town — Loading 3D Architecture & Residents...'
                            : `Entering Level ${newDepthNum} (${newDepthNum * 50} ft) — Loading 3D Dungeon & Bestiary...`)
                        : 'Loading High-Res Stone & Dungeon Textures...';
                    setLoadingCurtain(true, initialStageLabel, isDepthChangedTransition ? 18 : 38);
                    const finishAssetGate = () => {
                        if (gateSettled || gateToken !== sceneAssetGateSeq) return;
                        gateSettled = true;
                        ++sceneAssetGateSeq;
                        clearSceneAssetGateState();
                        window.gameSceneAssetsLoading = false;
                        const readyFrame = lastFrame || frame;
                        if (!gateAssetsReady || readyFrame !== frame) {
                            try {
                                dungeon.updateDungeon(readyFrame);
                            } catch (err) {
                                console.error('[Dungeon3D Error]', err);
                            }
                        }
                        setLoadingCurtain(false);
                        if (isFirstPlayTransition && window.HudTelemetry && typeof window.HudTelemetry.triggerFirstRunCoachmark === 'function') {
                            window.HudTelemetry.triggerFirstRunCoachmark();
                        }
                        if (window.chronicleManager && typeof window.chronicleManager.onFrame === 'function') {
                            window.chronicleManager.onFrame(readyFrame);
                        }
                    };
                    sceneAssetGateFailsafe = setTimeout(finishAssetGate, 24000);
                    dungeon.awaitSceneAssetsReady(frame, (done, total, label) => {
                        if (gateSettled || !sceneAssetGateInFlight || gateToken !== sceneAssetGateSeq) return;
                        const basePct = isDepthChangedTransition ? 18 : 38;
                        const spanPct = isDepthChangedTransition ? 78 : 58;
                        const pct = Math.min(97, basePct + Math.round((done / Math.max(1, total)) * spanPct));
                        setLoadingCurtain(true, label || 'Compiling 3D Shaders & Lighting...', pct);
                    }).then((res) => {
                        gateAssetsReady = (res === true);
                        finishAssetGate();
                    }).catch((err) => {
                        console.error('[Dungeon3D Asset Gate Error]', err);
                        finishAssetGate();
                    });
                } else if (sceneAssetGateInFlight) {
                    window.gameSceneAssetsLoading = true;
                } else {
                    window.gameSceneAssetsLoading = false;
                    try {
                        dungeon.updateDungeon(frame);
                    } catch (err) {
                        console.error('[Dungeon3D Error]', err);
                    }
                }
            }
            if (!window.gameSceneAssetsLoading && window.chronicleManager && typeof window.chronicleManager.onFrame === 'function') {
                try {
                    window.chronicleManager.onFrame(frame);
                } catch (err) {
                    console.error('[Chronicle Error]', err);
                }
            }
            // Update HUD
            try {
                hud.update(frame);
                sanitizeHudLegacyEmojis();
            } catch (err) {
                console.error('[HUD Error]', err);
            }
            // Auto-acknowledge engine -more- prompts in 3D play after HUD has captured the message into the log & banner
            if (!needsTerm && currentPhase === 'play' && frame && frame.ui && frame.ui.more && (frame.ui.overlay || 0) === 0 && network && typeof network.sendKey === 'function') {
                const row0More = (frame.term && frame.term.rows && frame.term.rows[0] && frame.term.rows[0].g) ? frame.term.rows[0].g.trim() : '';
                const moreAckSig = `${frame.seq || 0}:${frame.player ? frame.player.turn || 0 : 0}:${row0More}`;
                if (window.__lastAutoMoreAckSig !== moreAckSig) {
                    window.__lastAutoMoreAckSig = moreAckSig;
                    network.sendKey('space');
                }
            } else if (frame && (!frame.ui || !frame.ui.more)) {
                window.__lastAutoMoreAckSig = null;
            }
            // Update Terminal Toolbar & Context only when terminal view is visible (saves ~240ms/10 steps in 3D play)
            if (needsTerm || forceTerminal) {
                try {
                    updateTerminalToolbar(frame);
                } catch (err) {
                    console.error('[TerminalToolbar Error]', err);
                }
            }
        };
        network.onBye = (detail) => {
            if (window.__startWatchdog) {
                clearTimeout(window.__startWatchdog);
                window.__startWatchdog = null;
            }
            setLoadingCurtain(false);
            console.warn('[Angband3D] Disconnected:', detail);
            if (hud.setStatus) {
                hud.setStatus(engineMode === 'local' ? 'Local [Stopped]' : 'Cloud [Disconnected]');
            } else if (hud.pingBadge) {
                hud.pingBadge.textContent = engineMode === 'local' ? 'Local [Stopped]' : 'Cloud [Disconnected]';
            }
            if (detail) {
                const isHibernated = /saved|inactivity|timeout|disconnected/i.test(detail);
                if (!isHibernated) {
                    showRealmToast(`⚠️ ${detail}`);
                }
                const topBanner = document.getElementById('top-message-banner');
                const topText = document.getElementById('message-text');
                if (topBanner && topText) {
                    topText.textContent = isHibernated
                        ? `⚡ Standby (Progress Saved) • Move or tap anywhere to continue`
                        : `⏳ ${detail} Click or tap anywhere to resume.`;
                    topBanner.classList.remove('hidden');
                    topBanner.style.cursor = 'pointer';
                    const resumeHandler = () => {
                        topBanner.removeEventListener('click', resumeHandler);
                        topBanner.style.cursor = 'default';
                        network.manualDisconnect = false;
                        network.sessionHibernated = false;
                        network.connect(network.currentChar, false, network.currentSave, network.currentRealm || activeRealm);
                    };
                    topBanner.addEventListener('click', resumeHandler, { once: true });
                }
            }
            if (appState === 'game' && !lastFrame && !hasEnteredPlay) {
                returnToMainMenu();
            }
        };
        network.onError = (errMsg) => {
            if (window.__startWatchdog) {
                clearTimeout(window.__startWatchdog);
                window.__startWatchdog = null;
            }
            setLoadingCurtain(false);
            console.error('[Angband3D] Network Error:', errMsg);
            if (!hasEnteredPlay) {
                showRealmToast(`❌ Engine Error: ${errMsg}`);
            }
            if (appState === 'game' && !lastFrame && !hasEnteredPlay) {
                returnToMainMenu();
            }
        };
        network.onStatus = (status) => {
            if (hud.setStatus) {
                if (engineMode === 'local') {
                    hud.setStatus(status.includes('Error') ? status : 'Local [0ms]');
                } else {
                    hud.setStatus(status.includes('Connecting') ? 'Cloud [Connecting...]' : (status.includes('Connected') ? 'Cloud [Connected]' : status));
                }
            } else if (hud.pingBadge) {
                hud.pingBadge.textContent = status;
            }
        };
        network.onSavePersisted = (charName) => {
            console.log('[Angband3D] Save persisted to IndexedDB:', charName);
            if (hud && typeof hud.setStatus === 'function') {
                hud.setStatus('⚡ Saved to Device');
                setTimeout(() => hud.setPing(0), 2000);
            }
            if (window.SaveVaultClient && window.LocalSaveManager && typeof window.LocalSaveManager.getSaveData === 'function') {
                const slot = charName || (network && (network.currentSave || network.currentChar));
                const rk = activeRealm || 'angband';
                const isIronman = window.__yasdPermadeathMode === 'ironman' || (typeof HudTelemetry !== 'undefined' && HudTelemetry.getPermadeathMode && HudTelemetry.getPermadeathMode() === 'ironman');
                if (slot && (!lastFrame || !lastFrame.player || !lastFrame.player.dead)) {
                    window.LocalSaveManager.getSaveData(slot, rk).then((bytes) => {
                        if (bytes && bytes.length > 0) {
                            const meta = (lastFrame && lastFrame.player) ? { depth: lastFrame.player.depth || 0, turn: lastFrame.player.turn || 0, hp: lastFrame.player.hp || 0 } : {};
                            window.SaveVaultClient.syncLivingSnapshot(rk, slot, bytes, { ironman: isIronman, slot: 'living', meta });
                        }
                    }).catch(() => {});
                }
            }
        };
    }
    bindNetworkEventHandlers();
    if (window.SaveVaultClient && typeof window.SaveVaultClient.startHeartbeat === 'function') {
        window.SaveVaultClient.startHeartbeat(() => {
            if (appState !== 'game' || currentPhase !== 'play' || !lastFrame || !lastFrame.player || lastFrame.player.dead) return;
            const slot = network && (network.currentSave || network.currentChar || lastFrame.player.name);
            const rk = activeRealm || 'angband';
            const isIronman = window.__yasdPermadeathMode === 'ironman' || (typeof HudTelemetry !== 'undefined' && HudTelemetry.getPermadeathMode && HudTelemetry.getPermadeathMode() === 'ironman');
            if (engineMode === 'local' && slot && window.LocalSaveManager && typeof window.LocalSaveManager.getSaveData === 'function') {
                window.LocalSaveManager.getSaveData(slot, rk).then((bytes) => {
                    if (bytes && bytes.length > 0) {
                        const meta = { depth: lastFrame.player.depth || 0, turn: lastFrame.player.turn || 0, hp: lastFrame.player.hp || 0 };
                        window.SaveVaultClient.syncLivingSnapshot(rk, slot, bytes, { ironman: isIronman, slot: 'living', meta });
                    }
                }).catch(() => {});
            } else if (engineMode === 'cloud' && slot) {
                snapshotClientSaveToIndexedDB(slot, rk);
            }
        });
    }
    updateEngineModeUI();
    updateRealmUI();
    setupRealmModalEvents();
    setupCommandPaletteEvents();
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        let devErrCount = 0;
        const sendDevErr = (type, err) => {
            if (++devErrCount > 20 || !navigator.sendBeacon) return;
            const payload = JSON.stringify({ type, message: String(err?.message || err || ''), stack: String(err?.stack || '').slice(0, 800), realm: activeRealm, phase: currentPhase, seq: lastFrame?.seq || 0 });
            try { navigator.sendBeacon('/api/dev/client-error', new Blob([payload], { type: 'application/json' })); } catch (_) {}
        };
        window.addEventListener('error', (e) => sendDevErr('error', e.error || e.message));
        window.addEventListener('unhandledrejection', (e) => sendDevErr('unhandledrejection', e.reason));
        document.getElementById('viewport-canvas')?.addEventListener('webglcontextlost', () => sendDevErr('webglcontextlost', 'WebGL context lost'));
    }
    // Live 3D Celestial Diorama: When in Splash or Main Menu and no gameplay frame has arrived,
    // gently tilt camera pitch upward and orbit yaw so the Celestial Sky Dome & Town diorama shine through.
    // Pauses completely during active gameplay (zero idle rAF callbacks).
    let menuDioramaRafId = 0;
    function tickMenuDiorama(time) {
        if ((appState !== 'splash' && appState !== 'mainMenu') || lastFrame) {
            menuDioramaRafId = 0;
            return;
        }
        const dr = window.__dungeonRenderer || window.dungeon;
        if (dr && dr.camera) {
            dr.userPitchOffset = 0.22 + Math.sin(time * 0.0006) * 0.05;
            dr.targetYaw = (dr.targetYaw || 0) + 0.0006;
        }
        menuDioramaRafId = requestAnimationFrame(tickMenuDiorama);
    }
    function ensureMenuDioramaLoop() {
        if (!menuDioramaRafId && (appState === 'splash' || appState === 'mainMenu') && !lastFrame) {
            menuDioramaRafId = requestAnimationFrame(tickMenuDiorama);
        }
    }
    ensureMenuDioramaLoop();
    // 3. Initial Boot: Check URL query parameters
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('play') === '1' || urlParams.get('autoplay') === '1') {
        const isNew = urlParams.get('new') === '1' || urlParams.get('reroll') === '1';
        const charName = urlParams.get('char') || (isNew ? generateHeroName(activeRealm) : 'Adventurer');
        startGame({ charName, isNew, autoBirth: isNew });
    } else if (urlParams.get('demo') === '1' || window.location.hash === '#demo') {
        showSplash();
        showDemoModal('splash');
        checkSaves();
    } else {
        showSplash();
        checkSaves();
    }
}
if (typeof document !== 'undefined' && document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', __initApp, { once: true });
} else {
    __initApp();
}
})();
