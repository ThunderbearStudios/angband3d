/**
 * Angband3D WebSocket Client — Real-Time Game Stream Relay
 * Connects directly to the cloud C engine daemon, measures round-trip latency,
 * and queues user key commands.
 */

const CANONICAL_KEY_MAP = {
    escape: 'escape',
    esc: 'escape',
    enter: 'enter',
    return: 'return',
    tab: 'tab',
    space: 'space',
    spacebar: 'space',
    backspace: 'backspace',
    delete: 'delete',
    del: 'delete',
    arrowleft: 'left',
    left: 'left',
    arrowright: 'right',
    right: 'right',
    arrowup: 'up',
    up: 'up',
    arrowdown: 'down',
    down: 'down',
    home: 'home',
    end: 'end',
    pageup: 'pageup',
    pgup: 'pageup',
    pagedown: 'pagedown',
    pgdn: 'pagedown'
};

const VANILLA_LETTERS = 'abcdefgimnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

const KeySpec = {
    normalize(spec) {
        if (typeof spec !== 'string') return null;
        if (spec === ' ') return 'space';
        if (spec === '\t') return 'tab';
        if (spec === '\n' || spec === '\r' || spec === '\r\n') return 'enter';
        if (spec.length === 1) return spec;

        const trimmed = spec.trim();
        const lower = trimmed.toLowerCase();
        if (CANONICAL_KEY_MAP[lower]) return CANONICAL_KEY_MAP[lower];

        const cMatch = trimmed.match(/^[Cc]-([a-zA-Z0-9_[\]\\^@])$/);
        if (cMatch) return 'C-' + cMatch[1];

        if (/^#[a-z]{1,20}$/i.test(trimmed)) return trimmed.toLowerCase();

        return null;
    },

    vanillaLetter(i) {
        if (typeof i !== 'number' || isNaN(i) || i < 0 || i >= VANILLA_LETTERS.length) return null;
        return VANILLA_LETTERS[Math.floor(i)];
    }
};

class GameNetwork {
    constructor() {
        this.ws = null;
        this.connected = false;
        this.pingMs = 0;
        this.lastPingSent = 0;
        this.sessionId = null;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;
        this.pingTimer = null;

        this.onFrame = null;
        this.onHello = null;
        this.onBye = null;
        this.onError = null;
        this.onPing = null;
        this.onStatus = null;
        this.onQueue = null;
        this.onCommands = null;
        this.onSpells = null;
        this.onOfflineCommand = null;
        this.isInQueue = false;
        this.manualDisconnect = true;
        this.hasActiveGameSession = false;
        this.sessionHibernated = false;
        this.offlinePlayActive = false;
        this.offlineCommandQueue = [];
        this._lastReconnectAttemptMs = 0;

        try {
            this.sessionId = localStorage.getItem('angband3d_session_id') || null;
            const savedChar = localStorage.getItem('angband3d_session_char');
            if (savedChar) this.currentChar = savedChar;
            const savedSave = localStorage.getItem('angband3d_session_save');
            if (savedSave) this.currentSave = savedSave;
            const savedRealm = localStorage.getItem('angband3d_session_realm');
            if (savedRealm) this.currentRealm = savedRealm;
            const savedOfflineCmds = localStorage.getItem('angband3d_offline_cmd_queue');
            if (savedOfflineCmds) {
                const parsedCmds = JSON.parse(savedOfflineCmds);
                if (Array.isArray(parsedCmds)) this.offlineCommandQueue = parsedCmds.slice(0, 128);
            }
        } catch (_) {}

        const isInActiveGameView = () => {
            if (!this.hasActiveGameSession || this.manualDisconnect) return false;
            if (typeof window !== 'undefined' && window.__app && window.__app.network && window.__app.network !== this) return false;
            if (typeof window !== 'undefined' && window.__app && typeof window.__app.getAppState === 'function') {
                return window.__app.getAppState() === 'game';
            }
            return true;
        };

        if (typeof document !== 'undefined' && typeof window !== 'undefined') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible' && isInActiveGameView()) {
                    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
                        this.sessionHibernated = false;
                        this.reconnectAttempts = 0;
                        this.connect(this.currentChar, false, this.currentSave, this.currentRealm);
                    } else if (this.ws.readyState === WebSocket.OPEN) {
                        this.lastPingSent = performance.now();
                        try { this.ws.send(JSON.stringify({ t: 'ping', time: Date.now() })); } catch (_) {}
                    }
                }
            });
            window.addEventListener('online', () => {
                if (isInActiveGameView() && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
                    this.sessionHibernated = false;
                    this.reconnectAttempts = 0;
                    this.connect(this.currentChar, false, this.currentSave, this.currentRealm);
                }
            });
        }
    }

    connect(charName = 'Adventurer', isNew = false, saveFile = null, realm = 'angband', isCustomBirth = false, extraOpts = null) {
        const birthOpts = (isCustomBirth && typeof isCustomBirth === 'object')
            ? { ...isCustomBirth, ...(extraOpts && typeof extraOpts === 'object' ? extraOpts : {}) }
            : { customBirth: Boolean(isCustomBirth), ...(extraOpts && typeof extraOpts === 'object' ? extraOpts : {}) };
        const customFlag = Boolean(birthOpts.customBirth);
        const randomFlag = Boolean(birthOpts.randomBirth);
        const reviewFlag = Boolean(birthOpts.reviewBirth);
        this.disposed = false;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this._handshakeFastRetryTimer) {
            clearTimeout(this._handshakeFastRetryTimer);
            this._handshakeFastRetryTimer = null;
        }
        if (typeof window !== 'undefined') {
            window.gameNetworkConnecting = true;
        }
        this.manualDisconnect = false;
        this.hasActiveGameSession = true;
        this.sessionHibernated = false;
        this.isInQueue = false;
        this.isDead = false;
        this.currentChar = charName || this.currentChar || 'Adventurer';
        this.currentIsNew = isNew;
        const effectiveSave = saveFile || (!isNew ? (this.currentSave || (this.currentChar !== 'Adventurer' ? this.currentChar : null)) : null);
        this.currentSave = effectiveSave;
        this.requestedRealm = realm || this.currentRealm || 'angband';
        this.currentRealm = this.requestedRealm;

        // Invariant: Verify if the requested character, savefile, or realm matches what is stored in localStorage.
        // If the player starts a new game, switches saves, or switches realms, discard any stale sessionId!
        const reqSaveNorm = effectiveSave ? effectiveSave.toLowerCase().replace(/\.sav$/i, '').trim() : null;
        let storedSaveNorm = null;
        let storedRealm = null;
        try {
            const storedSave = localStorage.getItem('angband3d_session_save');
            if (storedSave) storedSaveNorm = storedSave.toLowerCase().replace(/\.sav$/i, '').trim();
            storedRealm = localStorage.getItem('angband3d_session_realm');
        } catch (_) {}

        const saveChanged = Boolean(reqSaveNorm && storedSaveNorm && reqSaveNorm !== storedSaveNorm);
        const realmChanged = Boolean(storedRealm && storedRealm !== this.currentRealm);

        // If explicitly starting fresh, switching realm, or switching save slot, drop stale session ID!
        // Note: Do NOT drop sessionId merely because in-game display name (currentChar) updated from the slot name.
        if (isNew || realmChanged || saveChanged) {
            this.sessionId = null;
            if (isNew) {
                this.offlineCommandQueue = [];
                try { localStorage.removeItem('angband3d_offline_cmd_queue'); } catch (_) {}
            }
            try {
                localStorage.removeItem('angband3d_session_id');
                if (effectiveSave) {
                    localStorage.setItem('angband3d_session_save', effectiveSave);
                } else {
                    localStorage.removeItem('angband3d_session_save');
                }
                localStorage.setItem('angband3d_session_realm', this.currentRealm);
            } catch (_) {}
        }

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const host = window.location.host;
        let wsUrl = `${protocol}//${host}/ws?user=${encodeURIComponent(this.currentChar)}`;
        if (isNew) {
            wsUrl += customFlag ? '&new=1&custom=1' : '&new=1';
            if (randomFlag) wsUrl += '&random=1';
            if (reviewFlag) wsUrl += '&review=1';
        }
        if (effectiveSave) {
            wsUrl += `&save=${encodeURIComponent(effectiveSave)}`;
        }
        if (this.currentRealm) {
            wsUrl += `&realm=${encodeURIComponent(this.currentRealm)}`;
            if (this.currentRealm === 'hengband') {
                const langMode = window.__langMode || (typeof localStorage !== 'undefined' ? (localStorage.getItem('angband3d_lang_mode') || localStorage.getItem('hengband_lang')) : null) || 'en';
                wsUrl += `&lang=${encodeURIComponent(langMode)}`;
            } else if (this.currentRealm === 'ryod' && isNew && typeof window !== 'undefined' && window.RyodCompiler && window.__activeRyodBlueprint) {
                wsUrl += `&bp=${encodeURIComponent(window.RyodCompiler.encodePermalink(window.__activeRyodBlueprint))}`;
            }
        }
        if (typeof window !== 'undefined' && window.__yasdPermadeathMode === 'ironman') {
            wsUrl += '&ironman=1';
        }
        if (isNew && typeof window !== 'undefined' && window.__bootSeed && /^[a-zA-Z0-9_-]{1,32}$/.test(String(window.__bootSeed))) {
            wsUrl += `&seed=${encodeURIComponent(String(window.__bootSeed))}`;
        }

        const protoList = ['angband3d'];
        try {
            const targetSlot = effectiveSave || this.currentChar || 'Adventurer';
            const ownerToken = localStorage.getItem(`angband3d_owner_${targetSlot}`) || localStorage.getItem(`angband3d_owner_${this.currentChar}`);
            if (ownerToken && /^[a-zA-Z0-9_.-]+$/.test(ownerToken)) {
                protoList.push(`owner.${ownerToken}`);
            }
        } catch (_) {}
        if (this.sessionId && !isNew && /^[a-zA-Z0-9_-]+$/.test(this.sessionId)) {
            protoList.push(`session.${this.sessionId}`);
        }
        const wsProtocols = protoList.length > 1 ? protoList : undefined;

        if (this.onStatus) this.onStatus(`Connecting to ${realm ? (realm.charAt(0).toUpperCase() + realm.slice(1)) : 'Cloud'} Realm...`);

        try {
            if (this.ws) {
                this.ws.onclose = null;
                this.ws.onerror = null;
                this.ws.onmessage = null;
                this.ws.onopen = null;
                try { this.ws.close(); } catch (_) {}
            }
        } catch (_) {}

        this.ws = wsProtocols ? new WebSocket(wsUrl, wsProtocols) : new WebSocket(wsUrl);

        if ((this._fastHandshakeRetries || 0) < 2) {
            this._handshakeFastRetryTimer = setTimeout(() => {
                this._handshakeFastRetryTimer = null;
                if (!this.manualDisconnect && !this.sessionHibernated && this.ws && this.ws.readyState === WebSocket.CONNECTING) {
                    this._fastHandshakeRetries = (this._fastHandshakeRetries || 0) + 1;
                    console.warn(`[Network] Handshake still CONNECTING after 5.5s — fast retry #${this._fastHandshakeRetries}`);
                    try { this.ws.close(); } catch (_) {}
                    this.connect(this.currentChar, this.currentIsNew, this.currentSave, this.currentRealm, isCustomBirth, extraOpts);
                }
            }, 5500);
        }

        this.ws.onopen = () => {
            if (this._handshakeFastRetryTimer) {
                clearTimeout(this._handshakeFastRetryTimer);
                this._handshakeFastRetryTimer = null;
            }
            this._fastHandshakeRetries = 0;
            this.connected = true;
            this.reconnectAttempts = 0;
            if (this.onStatus) this.onStatus('Connected to Cloud Realm');
            this.startPingHeartbeat();
        };

        this.ws.onmessage = (event) => {
            const str = event.data.trim();
            if (!str) return;

            try {
                const msg = JSON.parse(str);

                if (msg.t === 'hello') {
                    if (typeof window !== 'undefined') {
                        window.gameNetworkConnecting = false;
                    }
                    this.isInQueue = false;
                    this.reconnectAttempts = 0;

                    // Strict Invariant: Never allow the wrong realm or a fallback realm to be accepted
                    const wrongRealm = Boolean(this.requestedRealm && msg.realm && msg.realm !== this.requestedRealm);
                    if (msg.isFallback || wrongRealm) {
                        console.error(`[Network] Wrong realm or fallback rejected! Requested: "${this.requestedRealm}", received: "${msg.realm}", isFallback: ${msg.isFallback}. Aborting.`);
                        this.manualDisconnect = true;
                        if (this.reconnectTimer) {
                            clearTimeout(this.reconnectTimer);
                            this.reconnectTimer = null;
                        }
                        try { this.ws.close(); } catch (_) {}
                        const err = msg.fallbackNotice || `Requested realm "${this.requestedRealm}" could not be loaded (server sent "${msg.realm || 'fallback'}"). Fallback is strictly disabled.`;
                        if (this.onError) this.onError(err);
                        return;
                    }

                    if (msg.realm) {
                        this.currentRealm = msg.realm;
                    }
                    if (msg.saveSlot) {
                        this.currentSave = msg.saveSlot;
                    }
                    if (msg.sessionId) {
                        this.sessionId = msg.sessionId;
                        try {
                            localStorage.setItem('angband3d_session_id', msg.sessionId);
                            localStorage.setItem('angband3d_session_char', this.currentChar || '');
                            localStorage.setItem('angband3d_session_realm', this.currentRealm || 'angband');
                            if (this.currentSave) {
                                localStorage.setItem('angband3d_session_save', this.currentSave);
                            }
                        } catch (_) {}
                    }
                    if (msg.ownerToken) {
                        try {
                            const targetSlot = this.currentSave || this.currentChar || 'Adventurer';
                            localStorage.setItem(`angband3d_owner_${targetSlot}`, msg.ownerToken);
                            if (this.currentChar) {
                                localStorage.setItem(`angband3d_owner_${this.currentChar}`, msg.ownerToken);
                            }
                            if (typeof window !== 'undefined' && window.SaveVaultClient && typeof window.SaveVaultClient.setOwnerToken === 'function') {
                                window.SaveVaultClient.setOwnerToken(this.currentRealm || 'angband', targetSlot, msg.ownerToken);
                            }
                        } catch (_) {}
                    }
                    // CRITICAL: Once the engine session is initialized, subsequent reconnects must NOT send &new=1!
                    this.currentIsNew = false;
                    this.sessionHibernated = false;
                    this.offlinePlayActive = false;
                    if (msg.resumed && this.onStatus) {
                        this.onStatus('Resumed Live Session');
                    }
                    this.flushOfflineSync();
                    this._cachedMapRows = null;
                    this._cachedMapW = 0;
                    this._cachedMapH = 0;
                    this._cachedTermRows = null;
                    this._cachedTermW = 0;
                    this._cachedTermH = 0;
                    if (msg.protocol_minor >= 3 && (typeof window === 'undefined' || window.PROTOCOL_DELTA !== false) &&
                        (typeof localStorage === 'undefined' || localStorage.getItem('yasd_delta') !== '0')) {
                        this.sendCommand('delta on');
                    }
                    if (this.onHello) this.onHello(msg);
                } else if (msg.t === 'queue') {
                    this.isInQueue = (msg.status === 'waiting');
                    if (this.onQueue) this.onQueue(msg);
                } else if (msg.t === 'pong') {
                    if (this.lastPingSent > 0) {
                        this.pingMs = Math.round(performance.now() - this.lastPingSent);
                        if (this.onPing) this.onPing(this.pingMs);
                    }
                } else if (msg.t === 'frame') {
                    if (msg.map && Array.isArray(msg.map.rows)) {
                        if (msg.map.delta) {
                            if (!this._cachedMapRows || this._cachedMapW !== msg.map.w || this._cachedMapH !== msg.map.h) {
                                this.sendCommand('frame');
                                return;
                            }
                            for (const row of msg.map.rows) {
                                if (row && typeof row.y === 'number' && row.y >= 0 && row.y < this._cachedMapRows.length) {
                                    this._cachedMapRows[row.y] = row;
                                }
                            }
                            msg.map.rows = this._cachedMapRows.slice();
                            delete msg.map.delta;
                        } else {
                            this._cachedMapRows = msg.map.rows.slice();
                            this._cachedMapW = msg.map.w;
                            this._cachedMapH = msg.map.h;
                        }
                    } else if (msg.map === null) {
                        this._cachedMapRows = null;
                    }
                    if (msg.term && Array.isArray(msg.term.rows)) {
                        if (msg.term.delta) {
                            if (!this._cachedTermRows || this._cachedTermW !== msg.term.w || this._cachedTermH !== msg.term.h) {
                                this.sendCommand('frame');
                                return;
                            }
                            for (const row of msg.term.rows) {
                                if (row && typeof row.y === 'number' && row.y >= 0 && row.y < this._cachedTermRows.length) {
                                    this._cachedTermRows[row.y] = row;
                                }
                            }
                            msg.term.rows = this._cachedTermRows.slice();
                            delete msg.term.delta;
                        } else {
                            this._cachedTermRows = msg.term.rows.slice();
                            this._cachedTermW = msg.term.w;
                            this._cachedTermH = msg.term.h;
                        }
                    }
                    msg.realm = msg.realm || this.currentRealm || this.requestedRealm || 'angband';
                    // Strict Invariant: Reject frames if they belong to a different realm than requested
                    if (this.requestedRealm && msg.realm && msg.realm !== this.requestedRealm) {
                        console.error(`[Network] Frame received for wrong realm "${msg.realm}" (expected "${this.requestedRealm}"). Aborting.`);
                        this.manualDisconnect = true;
                        if (this.reconnectTimer) {
                            clearTimeout(this.reconnectTimer);
                            this.reconnectTimer = null;
                        }
                        try { this.ws.close(); } catch (_) {}
                        if (this.onError) this.onError(`Wrong realm "${msg.realm}" received from engine (expected "${this.requestedRealm}"). Fallbacks are disabled.`);
                        return;
                    }

                    this.currentIsNew = false;
                    if (msg.player) {
                        if (msg.player.name && msg.player.name !== 'PLAYER') {
                            if (!this.currentSave) {
                                this.currentSave = this.currentChar || msg.player.name;
                            }
                            this.currentChar = msg.player.name;
                            if (this._lastStoredChar !== msg.player.name) {
                                this._lastStoredChar = msg.player.name;
                                try {
                                    localStorage.setItem('angband3d_session_char', msg.player.name);
                                } catch (_) {}
                            }
                            if (this.currentSave && this._lastStoredSave !== this.currentSave) {
                                this._lastStoredSave = this.currentSave;
                                try {
                                    localStorage.setItem('angband3d_session_save', this.currentSave);
                                } catch (_) {}
                            }
                        }
                        if (msg.player.dead || (msg.player.hp !== undefined && msg.player.hp < 0 && msg.player.hp_max > 0)) {
                            this.isDead = true;
                        }
                    }
                    if (this.onFrame) this.onFrame(msg);
                } else if (msg.t === 'commands') {
                    if (typeof window !== 'undefined' && window.ActionCatalog && typeof window.ActionCatalog.ingestBridgeCommands === 'function') {
                        window.ActionCatalog.ingestBridgeCommands(msg);
                    }
                    if (this.onCommands) this.onCommands(msg);
                } else if (msg.t === 'spells') {
                    if (this.onSpells) this.onSpells(msg);
                } else if ((msg.t === 'ok' && msg.detail === 'saved') || msg.t === 'saved') {
                    if (this._pendingSaveResolve) {
                        this._pendingSaveResolve();
                    }
                    if (this.onSave) this.onSave(msg);
                } else if (msg.t === 'ok' && msg.detail === 'client_state_synced') {
                    if (this.onStatus) this.onStatus('⚡ Client State Synced');
                } else if (msg.t === 'error') {
                    const errText = (msg.message || msg.detail || '').trim();
                    const isNotInPlay = !errText || errText.toLowerCase().includes('not in play');
                    if (isNotInPlay) {
                        return;
                    }
                    console.error('[Engine Error]', errText);
                    this.manualDisconnect = true;
                    if (this.reconnectTimer) {
                        clearTimeout(this.reconnectTimer);
                        this.reconnectTimer = null;
                    }
                    if (this.onError) this.onError(errText);
                } else if (msg.t === 'bye' || msg.t === 'hibernated') {
                    this.sessionId = null;
                    if (msg.saveSlot) {
                        this.currentSave = msg.saveSlot;
                    }
                    try {
                        localStorage.removeItem('angband3d_session_id');
                        if (this.currentSave) {
                            localStorage.setItem('angband3d_session_save', this.currentSave);
                        }
                        if (this.currentChar) {
                            localStorage.setItem('angband3d_session_char', this.currentChar);
                        }
                    } catch (_) {}
                    const detailStr = msg.detail || (msg.t === 'hibernated' ? 'Dungeon paused due to inactivity — press any key to resume.' : 'Game session saved');
                    const isFatalRejection = /not installed|invalid owner token|maximum player/i.test(detailStr);
                    if (isFatalRejection) {
                        this.manualDisconnect = true;
                    } else {
                        // Session was saved due to idle/grace period: enter hibernated/offline-ready state so any key or click resumes seamlessly
                        this.sessionHibernated = true;
                        this.manualDisconnect = false;
                    }
                    if (this.reconnectTimer) {
                        clearTimeout(this.reconnectTimer);
                        this.reconnectTimer = null;
                    }
                    if (this.onBye) this.onBye(detailStr);
                }
            } catch (err) {
                // Raw non-JSON text frames are ignored. Any OTHER exception came from an
                // app handler (onFrame/onHello/...) and MUST be visible: swallowing it here
                // once hid a per-frame crash that left players in an empty 3D skybox.
                if (!(err instanceof SyntaxError)) {
                    console.error('[Network] Handler error:', err && err.stack ? err.stack : err);
                }
            }
        };

        this.ws.onerror = (err) => {
            console.error('[WebSocket Error]', err);
            if (this.onStatus) this.onStatus('Network connection error');
            if (this.onError) this.onError('WebSocket connection error');
        };

        this.ws.onclose = () => {
            if (this._handshakeFastRetryTimer) {
                clearTimeout(this._handshakeFastRetryTimer);
                this._handshakeFastRetryTimer = null;
            }
            if (typeof window !== 'undefined') {
                window.gameNetworkConnecting = false;
            }
            this.connected = false;
            this.stopPingHeartbeat();
            if (this.manualDisconnect) {
                if (this.onStatus) this.onStatus('Disconnected');
                return;
            }
            if (this.sessionHibernated) {
                if (this.onStatus) this.onStatus('Standby • Press any key or tap to continue');
                return;
            }
            // Unexpected disconnection (lag, socket reset, cell network blip).
            // Reconnect smoothly to existing running session; if offline, stay in offline-play mode without kicking player out!
            if (this.reconnectAttempts >= 8) {
                console.warn('[WebSocket] Offline continuation active — will sync to server on next input or network restore.');
                this.offlinePlayActive = true;
                if (this.onStatus) this.onStatus('⚡ Offline Play Active (Will Sync on Reconnect)');
                return;
            }
            if (this.onStatus) this.onStatus('Connection interrupted. Reconnecting...');
            const delay = Math.min(4000, 1000 + (this.reconnectAttempts * 500));
            this.reconnectAttempts++;
            if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => {
                if (!this.manualDisconnect && !this.sessionHibernated) {
                    this.connect(this.currentChar, false, this.currentSave, this.currentRealm);
                }
            }, delay);
        };
    }

    async saveGame() {
        if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        if (this.isDead) {
            console.log('[GameNetwork] Refusing to send save command: Player is dead, protecting living save.');
            return;
        }
        return new Promise(resolve => {
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this._pendingSaveResolve = null;
                    resolve();
                }
            }, 350);

            const prevResolve = this._pendingSaveResolve;
            this._pendingSaveResolve = () => {
                if (typeof prevResolve === 'function') {
                    try { prevResolve(); } catch (_) {}
                }
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    this._pendingSaveResolve = null;
                    resolve();
                }
            };
            this.sendCommand('save');
        });
    }

    async saveAndDisconnect() {
        const targetWs = this.ws;
        try {
            await this.saveGame();
        } catch (_) {}
        if (targetWs && targetWs.readyState === WebSocket.OPEN) {
            try { targetWs.send(JSON.stringify({ t: 'quit' })); } catch (_) {}
        }
        if (this.ws === targetWs) {
            this.disconnect();
        } else if (targetWs) {
            try { targetWs.close(); } catch (_) {}
        }
    }

    disconnect() {
        this.disposed = true;
        this.manualDisconnect = true;
        this.hasActiveGameSession = false;
        this.isInQueue = false;
        this.sessionId = null;
        this.currentSave = null;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this._handshakeFastRetryTimer) {
            clearTimeout(this._handshakeFastRetryTimer);
            this._handshakeFastRetryTimer = null;
        }
        this.stopPingHeartbeat();
        try {
            localStorage.removeItem('angband3d_session_id');
            localStorage.removeItem('angband3d_session_char');
            localStorage.removeItem('angband3d_session_save');
        } catch (_) {}
        if (this.ws) {
            const oldWs = this.ws;
            this.ws = null;
            oldWs.onopen = null;
            oldWs.onmessage = null;
            oldWs.onerror = null;
            oldWs.onclose = null;
            try { oldWs.close(); } catch (_) {}
        }
    }

    leaveQueue() {
        this.manualDisconnect = true;
        this.hasActiveGameSession = false;
        this.isInQueue = false;
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try { this.ws.send(JSON.stringify({ t: 'cancel' })); } catch (_) {}
            try { this.ws.close(); } catch (_) {}
        }
    }

    leaveSession(opts = null) {
        this.manualDisconnect = true;
        this.hasActiveGameSession = false;
        this.isInQueue = false;
        this.isDead = false;
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            const payload = opts && opts.discard ? { t: 'quit', discard: true } : { t: 'quit' };
            try { this.ws.send(JSON.stringify(payload)); } catch (_) {}
        }
        this.sessionId = null;
        try {
            localStorage.removeItem('angband3d_session_id');
            localStorage.removeItem('angband3d_session_char');
            localStorage.removeItem('angband3d_session_save');
        } catch (_) {}
        this.disconnect();
    }

    startPingHeartbeat() {
        this.stopPingHeartbeat();
        this._hiddenSinceMs = 0;
        this.pingTimer = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) {
                if (!this._hiddenSinceMs) this._hiddenSinceMs = Date.now();
                if (Date.now() - this._hiddenSinceMs > 60000) return;
            } else {
                this._hiddenSinceMs = 0;
            }
            if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.lastPingSent = performance.now();
                this.ws.send(JSON.stringify({ t: 'ping', time: Date.now() }));
            }
        }, 2000);
    }

    stopPingHeartbeat() {
        if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
        }
    }

    ensureConnected() {
        if (this.disposed) return false;
        if (typeof window !== 'undefined' && window.__app && window.__app.network && window.__app.network !== this) return false;
        if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) return true;
        if (this.ws && this.ws.readyState === WebSocket.CONNECTING) return false;
        const now = Date.now();
        if (now - (this._lastReconnectAttemptMs || 0) < 2000) return false;
        this._lastReconnectAttemptMs = now;
        this.manualDisconnect = false;
        this.sessionHibernated = false;
        this.reconnectAttempts = 0;
        this.connect(this.currentChar || 'Adventurer', false, this.currentSave, this.currentRealm || 'angband');
        return false;
    }

    queueOfflineCommand(cmd) {
        if (!cmd || typeof cmd !== 'string') return;
        if (cmd.startsWith('key ') || cmd.startsWith('keys ')) {
            this.offlineCommandQueue = this.offlineCommandQueue || [];
            if (this.offlineCommandQueue.length < 128) {
                this.offlineCommandQueue.push(cmd);
                try {
                    localStorage.setItem('angband3d_offline_cmd_queue', JSON.stringify(this.offlineCommandQueue));
                } catch (_) {}
            }
            if (typeof this.onOfflineCommand === 'function') {
                try { this.onOfflineCommand(cmd); } catch (_) {}
            }
        }
    }

    flushOfflineSync() {
        if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        if (this.offlineCommandQueue && this.offlineCommandQueue.length > 0) {
            const cmds = this.offlineCommandQueue.splice(0, 128);
            try {
                localStorage.removeItem('angband3d_offline_cmd_queue');
            } catch (_) {}
            try {
                this.ws.send(JSON.stringify({
                    t: 'sync_client_state',
                    commands: cmds
                }));
            } catch (_) {}
        }
    }

    sendKey(spec) {
        if (this.disposed) return false;
        const normalized = KeySpec.normalize(spec);
        if (normalized === null) {
            console.warn(`[Network] Dropping unrecognised key spec: ${JSON.stringify(spec)}`);
            return;
        }
        if (typeof window !== 'undefined' && window.chronicleManager && typeof window.chronicleManager.preemptForGameplay === 'function') {
            window.chronicleManager.preemptForGameplay('network_action');
        }
        this.lastSentKey = normalized;
        this.sentKeyCount = (this.sentKeyCount || 0) + 1;
        if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.queueOfflineCommand(`key ${normalized}`);
            this.ensureConnected();
            return;
        }
        this.ws.send(`key ${normalized}`);
    }

    sendCommand(cmd) {
        if (this.disposed) return false;
        if (typeof window !== 'undefined' && window.chronicleManager && typeof window.chronicleManager.preemptForGameplay === 'function') {
            window.chronicleManager.preemptForGameplay('network_action');
        }
        if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.queueOfflineCommand(cmd);
            this.ensureConnected();
            return;
        }
        this.ws.send(cmd);
    }

    sendTargetXY(x, y) {
        const tx = Math.round(Number(x));
        const ty = Math.round(Number(y));
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
        if (typeof window !== 'undefined' && window.YASD_FLAGS && window.YASD_FLAGS.TARGET_XY_DIRECT === false) return false;
        this.sendCommand(`targetxy ${tx} ${ty}`);
        return true;
    }
}

GameNetwork.KeySpec = KeySpec;
GameNetwork.prototype.KeySpec = KeySpec;

if (typeof window !== 'undefined') {
    window.GameNetwork = GameNetwork;
    window.Network = GameNetwork;
    window.KeySpec = KeySpec;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = GameNetwork;
    module.exports.Network = GameNetwork;
    module.exports.GameNetwork = GameNetwork;
    module.exports.KeySpec = KeySpec;
}
