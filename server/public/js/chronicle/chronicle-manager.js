/**
 * ChronicleManager — Master Coordinator for The Living Chronicle & Voiced Lorekeeper
 * Orchestrates UI window, drag/resize mechanics, frame evaluation, 3D canvas snapshot art,
 * interactive Q&A consultation, and tab visibility audio etiquette.
 */

function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function snapshotHeroVitals(player) {
    if (!player || typeof player !== 'object') return null;
    return {
        name: player.name,
        race: player.race,
        class: player.class || player.cls,
        sex: player.sex || player.gender,
        lev: player.lev ?? player.level ?? 1,
        depth: player.depth ?? 0,
        hp: player.hp ?? player.chp ?? 1,
        chp: player.chp ?? player.hp ?? 1,
        hp_max: player.hp_max ?? player.mhp ?? 1,
        mhp: player.mhp ?? player.hp_max ?? 1,
        sp: player.sp ?? player.csp ?? 0,
        sp_max: player.sp_max ?? player.msp ?? 0,
        au: player.au ?? player.gold ?? 0,
        turn: player.turn ?? 0,
        weapon_item: player.weapon_item || (player.equipped && player.equipped.weapon) || null,
        cut: player.cut ?? 0,
        stun: player.stun ?? 0,
        poisoned: player.poisoned ?? 0,
        confused: player.confused ?? 0,
        afraid: player.afraid ?? 0,
        blind: player.blind ?? 0
    };
}

class ChronicleManager {
    constructor() {
        this.store = (typeof window !== 'undefined' && window.ChronicleStore) ? window.ChronicleStore : (typeof ChronicleStore !== 'undefined' ? ChronicleStore : null);
        this.grounder = (typeof window !== 'undefined' && window.ChronicleGrounder) ? window.ChronicleGrounder : (typeof ChronicleGrounder !== 'undefined' ? ChronicleGrounder : null);
        this.filter = (typeof window !== 'undefined' && window.ChronicleFilter) ? new window.ChronicleFilter() : new ChronicleFilter();
        this.audio = (typeof window !== 'undefined' && window.ChronicleAudioRouter) ? new window.ChronicleAudioRouter() : new ChronicleAudioRouter();
        if (this.audio) {
            this.audio.onPlaybackEnded = () => {
                this.onAudioPlaybackEnded();
            };
        }
        this.llm = (typeof window !== 'undefined' && window.ChronicleLLMBridge) ? new window.ChronicleLLMBridge() : (typeof ChronicleLLMBridge !== 'undefined' ? new ChronicleLLMBridge() : null);

        if (this.llm) {
            this.llm.onStatusUpdate = (msg, isWarning = false) => {
                if (this.statusTextEl) {
                    this.statusTextEl.textContent = msg;
                    this.statusTextEl.style.color = isWarning ? '#fbbf24' : '#34d399';
                    clearTimeout(this._statusResetTimer);
                    this._statusResetTimer = setTimeout(() => {
                        if (this.statusTextEl) {
                            this.statusTextEl.textContent = 'Chronicle Active';
                            this.statusTextEl.style.color = '';
                        }
                    }, 5000);
                }
                if (this.inputModel) {
                    this.inputModel.value = this.llm.getActiveModel();
                }
                const chips = document.querySelectorAll('.btn-model-chip');
                if (chips && chips.length > 0) {
                    const curModel = this.llm.getActiveModel();
                    chips.forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === curModel));
                }
            };
        }

        this.activeChronicle = null;
        this.tradition = 'westmarch'; // 'noldor' | 'westmarch' | 'khazad'
        this.visible = false;
        this.dungeon = null;
        this.targetedCreature = null;
        this.targetedObject = null;
        this.currentCharacterSignature = null;
        this.characterDied = false;
        this.lastSeenMessages = [];

        // DOM Element Cache & Controls
        this.windowEl = null; this.headerEl = null; this.resizeHandleEl = null; this.scrollEl = null;
        this.listEl = null; this.navBtn = null; this.pauseNavBtn = null; this.vocalPillEl = null;
        this.hudToastEl = null; this._toastTimeout = null; this._pillInterruptedTimeout = null;
        this.btnPlayStory = null; this.btnStopStory = null; this.btnRewindStory = null; this.btnForwardStory = null;
        this.btnMute = null; this.btnSpeed = null; this.btnExpand = null; this.btnSettings = null;
        this.btnClose = null; this.btnSketch = null; this.sketchModal = null; this.sketchModalImg = null;
        this.sketchModalCaption = null; this.sketchModalGear = null; this.sketchModalTitle = null;
        this.btnDownloadSketchPng = null; this.btnCloseSketchModal = null; this._lastHeroSketchTime = 0;
        this._sketchAbortController = null; this._sketchReqSeq = 0;

        // Audiobook, Interactive Bar & Creature Target
        this.storyPlaylist = []; this.currentBeatIndex = 0; this.isStoryPlaying = false; this.pausedBeatIndex = null;
        this.playbackSessionId = 0; this.statusTextEl = null; this.lorekeeperQueryCount = 0;
        this.inputQuery = null; this.btnMic = null; this.btnSend = null; this.quickChips = [];
        this.targetPill = null; this.targetLabel = null; this.btnClearTarget = null;
        this.inspectPopover = null; this.inspectBadge = null; this.inspectName = null; this.inspectPill = null;
        this.inspectCloseBtn = null; this.inspectHpWrap = null; this.inspectHpFill = null; this.inspectHpText = null;
        this.inspectProse = null; this.inspectQuote = null; this.inspectTactics = null; this.inspectChatBtn = null;
        this.inspectVoiceBtn = null; this.inspectedEntity = null;
        this._openedTransiently = false; this._isInteractiveVoiceActive = false; this._isInteractiveCounselSpeaking = false;

        // Footer Actions, Settings Modal & Telemetry
        this.btnExportJson = null; this.btnExportHtml = null; this.btnImport = null; this.fileInput = null;
        this.settingsModal = null; this.selectEngine = null; this.selectSpeed = null;
        this.sliderReverb = null; this.valReverb = null; this.selectTradition = null; this.btnTestVoice = null;
        this.selectProvider = null; this.inputApiKey = null; this.btnPasteApiKey = null; this.btnClearApiKey = null;
        this.apiKeyStatus = null; this.inputModel = null; this.inputEndpoint = null; this.btnTestLLM = null;
        this.testStatus = null; this.btnSettingsClose = null; this.btnSettingsSave = null;
        this.isSpeakingBeat = false; this.isVoiceLoading = false;
        this.lastSeenTurn = null; this.lastEngineTurn = null; this.lastSeenDepth = null;

        // Real-Time Unvoiced Action Ledger & Catch-Up Engine
        this.unvoicedEventLedger = [];
        this.voicingHeroSnapshot = null;
        this.activeMythicVow = null;
        this.lastTriggeredEvent = null;
        this.inspectedEntity = null;
        this._lastPerilPreWarmTime = 0;
        this._lastScenePreWarmTime = 0;
        this._lastPreWarmedDepth = -1;
        this._lastPrewarmPos = null;
        this._lastRenderedChapterSig = '';
        if (this._prewarmedCreatureKeys && typeof this._prewarmedCreatureKeys.clear === 'function') this._prewarmedCreatureKeys.clear();
        this.liveHero = null;
        this._lastCatchUpTriggerTurn = 0;
        this._lastStagingTime = 0;

        this.initialized = false;
    }

    _isAudioMuted() {
        if (!this.audio) return true;
        if (typeof this.audio.isMuted === 'function') return this.audio.isMuted();
        if (this.audio.enabled === false) return true;
        if (typeof this.audio.voiceVolume === 'number' && this.audio.voiceVolume <= 0) return true;
        return false;
    }

    init(dungeon, soundEngine) {
        if (this.initialized) return;

        // Standalone Client Guard: The Tome is strictly available only on the Web Client (yasd3d.com)
        if (typeof window !== 'undefined' && (
            window.Capacitor !== undefined ||
            window.location?.protocol === 'capacitor:' ||
            window.isNativeAndroidApp === true ||
            window.location?.hostname === 'angband3d.local' ||
            (window.chrome && window.chrome.webview !== undefined) ||
            document.body?.classList?.contains('is-standalone')
        )) {
            const win = document.getElementById('chronicle-window');
            if (win) win.style.display = 'none';
            const nav = document.getElementById('btn-toggle-chronicle');
            if (nav) nav.style.display = 'none';
            const pauseNav = document.getElementById('btn-pause-chronicle');
            if (pauseNav) pauseNav.style.display = 'none';
            return;
        }

        this.dungeon = dungeon;

        // Cache DOM Elements
        this.windowEl = document.getElementById('chronicle-window');
        this.headerEl = document.getElementById('chronicle-header');
        this.resizeHandleEl = document.getElementById('chronicle-resize-handle');
        this.scrollEl = document.getElementById('chronicle-scroll');
        this.listEl = document.getElementById('chronicle-list');
        this.navBtn = document.getElementById('btn-toggle-chronicle');
        this.pauseNavBtn = document.getElementById('btn-pause-chronicle');
        this.btnStoryPromptTome = document.getElementById('btn-chronicle-prompt-tale');
        this.btnSketch = document.getElementById('chronicle-sketch-btn');
        this.sketchModal = document.getElementById('chronicle-sketch-modal');
        this.sketchModalImg = document.getElementById('chronicle-sketch-modal-img');
        this.sketchModalCaption = document.getElementById('chronicle-sketch-modal-caption');
        this.sketchModalGear = document.getElementById('chronicle-sketch-modal-gear');
        this.sketchModalTitle = document.getElementById('chronicle-sketch-modal-title');
        this.btnDownloadSketchPng = document.getElementById('btn-download-sketch-png');
        this.btnCloseSketchModal = document.getElementById('btn-close-sketch-modal');
        this.vocalPillEl = document.getElementById('chronicle-vocal-pill');
        this.hudToastEl = document.getElementById('chronicle-hud-toast');

        if (!this.windowEl) {
            console.warn('[ChronicleManager] #chronicle-window not found in DOM.');
            return;
        }

        // Initialize Audio Sub-system
        if (soundEngine) {
            this.audio.init(soundEngine);
        }

        // Connect voice loading state and granular vocal state callbacks for visual feedback & anti-click guarding
        if (this.audio) {
            this.audio.onLoadingStateChange = (loading, details) => {
                this.onVoiceLoadingState(loading, details);
            };
            this.audio.onVocalStateChange = (state, telemetry) => {
                this.onVocalStateChanged(state, telemetry);
            };
            this.audio.onPlaybackEnded = () => {
                this.onAudioPlaybackEnded();
            };
        }

        // Cache Control Buttons
        this.btnPlayStory = document.getElementById('btn-chronicle-play');
        this.btnStopStory = document.getElementById('btn-chronicle-stop');
        this.btnRewindStory = document.getElementById('btn-chronicle-rewind');
        this.btnForwardStory = document.getElementById('btn-chronicle-forward');
        this.btnMute = document.getElementById('btn-chronicle-mute');
        this.btnSpeed = document.getElementById('btn-chronicle-speed');
        this.btnPin = document.getElementById('btn-chronicle-pin');
        this.btnExpand = document.getElementById('btn-chronicle-expand');
        this.btnSettings = document.getElementById('btn-chronicle-settings');
        this.btnClose = document.getElementById('btn-chronicle-close');
        this.isPinned = false;
        try {
            if (typeof localStorage !== 'undefined') {
                this.isPinned = localStorage.getItem('angband3d_chronicle_pinned') === '1';
            }
        } catch (_) {}
        this.statusTextEl = document.getElementById('chronicle-status-text');

        // Cache Q&A Bar & Target Pill
        this.inputQuery = document.getElementById('chronicle-query-input');
        this.btnMic = document.getElementById('btn-chronicle-mic');
        this.btnSend = document.getElementById('btn-chronicle-send');
        this.quickChips = document.querySelectorAll('.quick-topic-chip');
        this.targetPill = document.getElementById('chronicle-target-pill');
        this.targetLabel = document.getElementById('chronicle-target-label');
        this.btnClearTarget = document.getElementById('btn-chronicle-clear-target');

        // Cache Non-Modal 3D Entity Inspection Popover
        this.inspectPopover = document.getElementById('entity-inspect-popover');
        this.inspectBadge = document.getElementById('inspect-popover-badge');
        this.inspectName = document.getElementById('inspect-popover-name');
        this.inspectPill = document.getElementById('inspect-popover-pill');
        this.inspectCloseBtn = document.getElementById('inspect-popover-close');
        this.inspectHpWrap = document.getElementById('inspect-popover-hp-wrap');
        this.inspectHpFill = document.getElementById('inspect-popover-hp-fill');
        this.inspectHpText = document.getElementById('inspect-popover-hp-text');
        this.inspectProse = document.getElementById('inspect-popover-prose');
        this.inspectQuote = document.getElementById('inspect-popover-quote');
        this.inspectTactics = document.getElementById('inspect-popover-tactics');
        this.inspectChatBtn = document.getElementById('inspect-popover-chat-btn');
        this.inspectVoiceBtn = document.getElementById('inspect-popover-voice-btn');

        // Cache Footer Buttons
        this.btnExportJson = document.getElementById('btn-chronicle-export-json');
        this.btnExportHtml = document.getElementById('btn-chronicle-export-html');
        this.btnImport = document.getElementById('btn-chronicle-import');
        this.fileInput = document.getElementById('chronicle-file-input');

        // Cache Settings Modal
        this.settingsModal = document.getElementById('chronicle-settings-modal');
        this.selectEngine = document.getElementById('chronicle-setting-engine');
        this.selectSpeed = document.getElementById('chronicle-setting-speed');
        this.sliderReverb = document.getElementById('chronicle-setting-reverb');
        this.valReverb = document.getElementById('chronicle-reverb-value');
        this.selectTradition = document.getElementById('chronicle-setting-tradition');
        this.btnTestVoice = document.getElementById('btn-chronicle-test-voice');
        this.selectProvider = document.getElementById('chronicle-setting-provider');
        this.inputApiKey = document.getElementById('chronicle-setting-apikey');
        this.btnPasteApiKey = document.getElementById('btn-paste-apikey');
        this.btnClearApiKey = document.getElementById('btn-clear-apikey');
        this.apiKeyStatus = document.getElementById('chronicle-apikey-status');
        this.inputModel = document.getElementById('chronicle-setting-model');
        this.inputEndpoint = document.getElementById('chronicle-setting-endpoint');
        this.btnTestLLM = document.getElementById('btn-chronicle-test-llm');
        this.testStatus = document.getElementById('chronicle-test-status');
        this.btnSettingsClose = document.getElementById('btn-chronicle-settings-close');
        this.btnSettingsSave = document.getElementById('btn-chronicle-settings-save');
        this.checkEnforceFree = document.getElementById('chronicle-setting-enforce-free');

        // Bind Event Listeners
        this.bindEvents();

        const realm = this.getActiveRealm();
        // Restore active story from localStorage only if explicitly imported
        this.activeChronicle = this.store ? this.store.loadActive(realm) : null;
        if (this.activeChronicle && this.activeChronicle.isManuallyImported) {
            this.renderAllChapters();
        } else {
            if (this.listEl) this.listEl.innerHTML = '';
        }

        // Automatic Zero-Config Management:
        // Gemini Native Audio, elder British storyteller Enceladus, and 10% subterranean reverb
        // are always managed automatically under the hood without exposing manual settings controls.
        if (this.audio) {
            this.audio.setEngine('gemini');
            this.audio.setReverbVolume(0.10);
            if (typeof this.audio.setRealm === 'function') {
                this.audio.setRealm(realm);
            }
        }
        if (this.llm) {
            this.llm.saveSettings({
                provider: 'gemini',
                model: 'gemini-3.8-flash',
                enforceFreeTier: true
            });
        }

        // Update UI Button states
        this.updatePinUI();
        this.updateAudioControlsUI();
        this.updateLanguageUI();

        // Tab Visibility Safety: Pause speech on hidden, restore on return
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', () => {
                if (document.hidden && this.audio) {
                    this.audio.stopSpeaking();
                }
            });
        }

        this.initialized = true;
    }

    bindEvents() {
        // Navbar Toggle Button
        if (this.navBtn) {
            this.navBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.toggleWindow();
            });
        }
        if (this.pauseNavBtn) {
            this.pauseNavBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.toggleWindow();
            });
        }
        if (this.btnStoryPromptTome) {
            this.btnStoryPromptTome.addEventListener('click', (e) => {
                e.preventDefault();
                this.requestStoryPrompt();
            });
        }
        if (this.btnSketch) {
            this.btnSketch.addEventListener('click', (e) => {
                e.preventDefault();
                this.promptHeroActionSketch();
            });
        }
        if (this.btnCloseSketchModal) {
            this.btnCloseSketchModal.addEventListener('click', (e) => {
                e.preventDefault();
                this.closeSketchLightbox();
            });
        }
        if (this.sketchModal) {
            this.sketchModal.addEventListener('click', (e) => {
                if (e.target === this.sketchModal) {
                    this.closeSketchLightbox();
                }
            });
        }

        // Safe Global Hotkeys for Chronicle Window & Audio Playback
        // NOTE: Standard movement (ArrowUp, ArrowDown, Shift+ArrowLeft, Shift+ArrowRight, k, j)
        // and game prompts (Space) must NEVER be intercepted while navigating the dungeon!
        // All Chronicle shortcuts require Alt to avoid conflicting with core Angband controls.
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('keydown', (e) => {
                if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

                if (e.key === 'Escape' && this.sketchModal && !this.sketchModal.classList.contains('hidden') && this.sketchModal.style.display !== 'none') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    this.closeSketchLightbox();
                    return;
                }

                if (e.altKey) {
                    // Alt + C: Toggle Living Chronicle window
                    if (e.key === 'c' || e.key === 'C') {
                        e.preventDefault();
                        this.toggleWindow();
                        return;
                    }

                    // Alt + P / Alt + Space: Play / Pause Story Audio
                    if (e.key === 'p' || e.key === 'P' || e.code === 'Space') {
                        e.preventDefault();
                        this.toggleStoryPlayback();
                        return;
                    }

                    // Alt + [: Rewind to previous paragraph
                    if (e.key === '[' || e.code === 'BracketLeft') {
                        e.preventDefault();
                        this.rewindStoryPlayback();
                        return;
                    }

                    // Alt + ]: Skip to next paragraph
                    if (e.key === ']' || e.code === 'BracketRight') {
                        e.preventDefault();
                        this.forwardStoryPlayback();
                        return;
                    }

                    // Alt + S: Stop audio playback
                    if (e.key === 's' || e.key === 'S') {
                        e.preventDefault();
                        this.stopStoryPlayback();
                        return;
                    }

                    // Alt + T: Weave On-Demand Saga Tale
                    if (e.key === 't' || e.key === 'T') {
                        e.preventDefault();
                        this.requestStoryPrompt();
                        return;
                    }

                    // Alt + K: Hero Action Sketch
                    if (e.key === 'k' || e.key === 'K') {
                        e.preventDefault();
                        this.promptHeroActionSketch();
                        return;
                    }
                }
            });
        }

        // Window & Audio Playback Button Controls
        if (this.btnPlayStory) {
            this.btnPlayStory.addEventListener('click', () => {
                if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock();
                this.toggleStoryPlayback();
            });
        }
        if (this.btnStopStory) {
            this.btnStopStory.addEventListener('click', () => this.stopStoryPlayback());
        }
        if (this.btnRewindStory) {
            this.btnRewindStory.addEventListener('click', () => this.rewindStoryPlayback());
        }
        if (this.btnForwardStory) {
            this.btnForwardStory.addEventListener('click', () => this.forwardStoryPlayback());
        }

        if (this.btnClose) {
            this.btnClose.addEventListener('click', () => this.hideWindow());
        }

        if (this.btnPin) {
            this.btnPin.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.togglePin();
            });
        }

        if (this.btnExpand) {
            this.btnExpand.addEventListener('click', () => {
                if (this.windowEl) {
                    const min = this.windowEl.classList.toggle('minimized');
                    this.btnExpand.textContent = min ? '+' : '−';
                    this.btnExpand.title = min ? 'Restore Tome' : 'Minimize / Shade Tome';
                }
            });
        }

        const btnAskToggle = typeof document !== 'undefined' ? document.getElementById('btn-chronicle-ask-toggle') : null;
        if (btnAskToggle && this.windowEl) {
            btnAskToggle.addEventListener('click', () => {
                const open = this.windowEl.classList.toggle('ask-drawer-open');
                btnAskToggle.classList.toggle('active', open);
                btnAskToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open && this.inputQuery) {
                    setTimeout(() => { try { this.inputQuery.focus(); } catch (_) {} }, 30);
                }
            });
        }

        const btnArchiveToggle = typeof document !== 'undefined' ? document.getElementById('btn-chronicle-archive-toggle') : null;
        if (btnArchiveToggle && this.windowEl) {
            btnArchiveToggle.addEventListener('click', () => {
                const open = this.windowEl.classList.toggle('archive-drawer-open');
                btnArchiveToggle.classList.toggle('active', open);
                btnArchiveToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
        }

        if (this.windowEl) {
            this.windowEl.addEventListener('click', (e) => {
                const chip = e.target && typeof e.target.closest === 'function'
                    ? e.target.closest('.quick-topic-chip, .chronicle-topic-chip')
                    : null;
                if (chip) {
                    const query = chip.getAttribute('data-query') || chip.textContent.trim();
                    if (query) {
                        if (this.inputQuery) this.inputQuery.value = query;
                        this.submitUserQuery({ instantChip: true });
                    }
                }
            });
        }

        if (this.btnMute) {
            this.btnMute.addEventListener('click', () => {
                if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock();
                const nowMuted = this.audio.enabled; // Toggle
                this.audio.setMuted(nowMuted);
                this.updateAudioControlsUI();
            });
        }

        if (this.btnSpeed) {
            this.btnSpeed.addEventListener('click', () => {
                const speeds = [0.75, 0.85, 1.0, 1.25, 1.5];
                const current = this.audio ? this.audio.speed : 1.0;
                let nextIdx = speeds.findIndex(s => Math.abs(s - current) < 0.02) + 1;
                if (nextIdx >= speeds.length || nextIdx < 0) nextIdx = 0;
                const nextSpeed = speeds[nextIdx];
                this.audio.setSpeed(nextSpeed);
                this.updateAudioControlsUI();
            });
        }

        // Voice Speed Selector in Settings Modal
        if (this.selectSpeed) {
            this.selectSpeed.addEventListener('change', () => {
                const spd = parseFloat(this.selectSpeed.value) || 1.0;
                if (this.audio) this.audio.setSpeed(spd);
                this.updateAudioControlsUI();
            });
        }

        // Voice Engine Selection
        if (this.selectEngine) {
            this.selectEngine.addEventListener('change', () => {
                const eng = this.selectEngine.value;
                if (this.audio) this.audio.setEngine(eng);
                if (this.statusTextEl) {
                    this.statusTextEl.textContent = eng === 'gemini' ? '✨ Engine: Gemini Native Audio' : '🎙️ Engine: Edge Neural';
                }
            });
        }

        // Subterranean Reverb Slider
        if (this.sliderReverb) {
            const updateReverb = () => {
                const val = parseInt(this.sliderReverb.value, 10);
                if (this.valReverb) this.valReverb.textContent = `${val}%`;
                if (this.audio) this.audio.setReverbVolume(val / 100);
            };
            this.sliderReverb.addEventListener('input', updateReverb);
            this.sliderReverb.addEventListener('change', updateReverb);
        }

        // Audition Voice Button in Settings Modal: Auditions the Master Chronicler Enceladus
        if (this.btnTestVoice) {
            this.btnTestVoice.addEventListener('click', async () => {
                if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock();
                const sampleText = "Deep in the subterranean vaults of Angband, iron doors groan upon rusted hinges. Steel your courage, mortal, for the shadows stir.";
                if (this.audio) {
                    const wasMuted = !this.audio.enabled;
                    if (wasMuted) {
                        this.audio.setMuted(false);
                        this.updateAudioControlsUI();
                    }
                    const currentRealm = this.getActiveRealm();
                    const sampleVoice = (this.grounder && typeof this.grounder.getLorekeeperVoice === 'function')
                        ? this.grounder.getLorekeeperVoice(currentRealm, 'male')
                        : (this.audio && this.audio.narratorVoice ? this.audio.narratorVoice : 'Enceladus');
                    if (this.testStatus) {
                        this.testStatus.style.color = '#ffd700';
                        this.testStatus.textContent = `✨ Auditioning Master Chronicler (${sampleVoice})...`;
                    }
                    try {
                        const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, this.currentHero, 'exploration', this.tradition, false, currentRealm, this.getLanguageMode()) : null;
                        const vName = (narrProfile && narrProfile.geminiVoice) || sampleVoice;
                        await this.audio.speakUtterance(sampleText, 'narrator', '', vName, {
                            engine: 'gemini',
                            geminiVoice: vName,
                            geminiTag: (narrProfile && narrProfile.geminiTag) || '[expressive, older British storyteller]',
                            directorNote: (narrProfile && narrProfile.directorNote) || 'An expressive, resonant fireside chronicler',
                            emotion: 'solemn'
                        });
                        if (this.testStatus) {
                            this.testStatus.style.color = '#4ade80';
                            this.testStatus.textContent = '✓ Master Chronicler audition complete.';
                            setTimeout(() => { if (this.testStatus) this.testStatus.textContent = ''; }, 4000);
                        }
                    } catch (e) {
                        if (this.testStatus) {
                            this.testStatus.style.color = '#f87171';
                            this.testStatus.textContent = `Audition error: ${e.message}`;
                        }
                    }
                }
            });
        }

        // Settings Open / Close / Save Handlers
        if (this.btnSettings && this.settingsModal) {
            this.btnSettings.addEventListener('click', () => this.openSettings());
        }
        if (this.btnSettingsClose && this.settingsModal) {
            this.btnSettingsClose.addEventListener('click', () => this.closeSettings());
        }
        if (this.btnSettingsSave && this.settingsModal) {
            this.btnSettingsSave.addEventListener('click', () => this.closeSettings());
        }

        // Clipboard Paste API Key Button
        if (this.btnPasteApiKey && this.inputApiKey) {
            this.btnPasteApiKey.addEventListener('click', async () => {
                let pasted = '';
                if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
                    try {
                        pasted = await navigator.clipboard.readText();
                    } catch (err) {
                        console.warn('[ChronicleManager] Clipboard readText blocked:', err);
                    }
                }
                if (pasted) {
                    this.inputApiKey.value = pasted.trim();
                    if (this.llm) {
                        this.llm.saveSettings({ apiKey: this.inputApiKey.value });
                    }
                    if (this.apiKeyStatus) {
                        this.apiKeyStatus.textContent = '✓ Pasted & Saved locally!';
                        setTimeout(() => { if (this.apiKeyStatus) this.apiKeyStatus.textContent = ''; }, 3000);
                    }
                } else {
                    this.inputApiKey.focus();
                    this.inputApiKey.select();
                    if (this.apiKeyStatus) {
                        this.apiKeyStatus.textContent = 'Press Ctrl+V to paste';
                        setTimeout(() => { if (this.apiKeyStatus) this.apiKeyStatus.textContent = ''; }, 3000);
                    }
                }
            });
        }

        // Clear API Key Button
        if (this.btnClearApiKey && this.inputApiKey) {
            this.btnClearApiKey.addEventListener('click', () => {
                this.inputApiKey.value = '';
                if (this.llm) {
                    this.llm.saveSettings({ apiKey: '' });
                }
                if (this.apiKeyStatus) {
                    this.apiKeyStatus.textContent = '✓ Cleared';
                    clearTimeout(this._apiKeyStatusTimer);
                    this._apiKeyStatusTimer = setTimeout(() => {
                        if (this.apiKeyStatus) this.apiKeyStatus.textContent = '';
                    }, 2500);
                }
            });
        }

        // API Key Instant Auto-save
        if (this.inputApiKey) {
            const handleApiKeyChange = () => {
                const key = this.inputApiKey.value.trim();
                if (this.llm) {
                    this.llm.saveSettings({ apiKey: key });
                }
                if (this.apiKeyStatus) {
                    this.apiKeyStatus.textContent = '✓ Saved locally';
                    clearTimeout(this._apiKeyStatusTimer);
                    this._apiKeyStatusTimer = setTimeout(() => {
                        if (this.apiKeyStatus) this.apiKeyStatus.textContent = '';
                    }, 2500);
                }
            };
            this.inputApiKey.addEventListener('input', handleApiKeyChange);
            this.inputApiKey.addEventListener('change', handleApiKeyChange);
            this.inputApiKey.addEventListener('paste', () => setTimeout(handleApiKeyChange, 50));
        }

        // Settings Tabs Switching
        const tabBtns = document.querySelectorAll('.settings-tab-btn');
        if (tabBtns && tabBtns.length > 0) {
            tabBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const tabKey = btn.getAttribute('data-tab');
                    tabBtns.forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    document.querySelectorAll('.settings-tab-pane').forEach(p => p.classList.remove('active'));
                    const targetPane = document.getElementById(`pane-setting-${tabKey}`);
                    if (targetPane) targetPane.classList.add('active');
                });
            });
        }

        // Model Preset Chips
        const modelChips = document.querySelectorAll('.btn-model-chip');
        if (modelChips && modelChips.length > 0) {
            modelChips.forEach(chip => {
                chip.addEventListener('click', () => {
                    const chosen = chip.getAttribute('data-model');
                    modelChips.forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    if (this.inputModel && chosen) {
                        this.inputModel.value = chosen;
                        if (this.llm) {
                            this.llm.saveSettings({ model: chosen });
                        }
                        if (this.apiKeyStatus) {
                            this.apiKeyStatus.textContent = `✓ Selected: ${chosen}`;
                            setTimeout(() => { if (this.apiKeyStatus) this.apiKeyStatus.textContent = ''; }, 2500);
                        }
                    }
                });
            });
        }

        // Free Tier Enforce Checkbox
        if (this.checkEnforceFree) {
            this.checkEnforceFree.addEventListener('change', () => {
                if (this.llm) {
                    this.llm.saveSettings({ enforceFreeTier: this.checkEnforceFree.checked });
                }
            });
        }

        // Literary Tradition Preview Synchronization
        if (this.selectTradition) {
            const updateTraditionPreview = () => {
                const val = this.selectTradition.value;
                if (this.audio) this.audio.setTradition(val);
                const nameEl = document.getElementById('tradition-preview-name');
                const styleEl = document.getElementById('tradition-preview-style');
                const quoteEl = document.getElementById('tradition-preview-quote');
                if (!nameEl) return;
                if (val === 'noldor') {
                    nameEl.textContent = 'The Annals of the Noldor';
                    if (styleEl) styleEl.textContent = 'Perspective: High elven nobility, sorrow of the Silmarils, and ancient starlight.';
                    if (quoteEl) quoteEl.textContent = '"O Elbereth Gilthoniel, silivren penna míriel o menel aglar elenath! We remember the elder beauty and the tears unnumbered."';
                } else if (val === 'khazad') {
                    nameEl.textContent = 'The Record of Khazad-Dûm';
                    if (styleEl) styleEl.textContent = 'Perspective: Unyielding dwarven stonecraft, deep vaults, and ancient blood-feuds.';
                    if (quoteEl) quoteEl.textContent = '"The world was young, the mountains green, no stain yet on the Moon was seen... We strike true and hold the iron gates."';
                } else {
                    nameEl.textContent = 'The Red Book of Westmarch';
                    if (styleEl) styleEl.textContent = 'Perspective: Mortal courage, humble hearths, and the lingering shadow of Mordor.';
                    if (quoteEl) quoteEl.textContent = '"Still round the corner there may wait a new road or a secret gate; and though we pass them by today, tomorrow we may come this way..."';
                }
            };
            this.selectTradition.addEventListener('change', updateTraditionPreview);
        }

        // Model Input auto-save on input/change with auto-upgrade
        if (this.inputModel) {
            const handleModelChange = () => {
                let m = this.inputModel.value.trim();
                if (m.includes('1.5-flash') || m.includes('2.0-flash')) {
                    m = 'gemini-3.8-flash';
                    this.inputModel.value = m;
                }
                if (this.llm) {
                    this.llm.saveSettings({ model: m });
                }
                // Update active chip highlight
                const chips = document.querySelectorAll('.btn-model-chip');
                if (chips) {
                    chips.forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === m));
                }
            };
            this.inputModel.addEventListener('input', handleModelChange);
            this.inputModel.addEventListener('change', handleModelChange);
        }

        // Test Connection Button
        if (this.btnTestLLM) {
            this.btnTestLLM.addEventListener('click', async () => {
                if (!this.llm) return;
                const prov = this.selectProvider ? this.selectProvider.value : 'offline';
                const key = this.inputApiKey ? this.inputApiKey.value.trim() : '';
                const model = this.inputModel ? this.inputModel.value.trim() : '';
                const endpoint = this.inputEndpoint ? this.inputEndpoint.value.trim() : '';

                if (this.testStatus) {
                    this.testStatus.style.color = '#ffd700';
                    this.testStatus.textContent = '⏳ Testing connection...';
                }

                try {
                    const res = await this.llm.testConnection(model);
                    if (this.testStatus) {
                        if (res && res.ok) {
                            this.testStatus.style.color = '#4ade80';
                            this.testStatus.textContent = `✓ ${res.message || 'Connected successfully!'}`;
                        } else {
                            this.testStatus.style.color = '#f87171';
                            this.testStatus.textContent = `✕ ${res.error || 'Connection failed'}`;
                        }
                    }
                } catch (e) {
                    if (this.testStatus) {
                        this.testStatus.style.color = '#f87171';
                        this.testStatus.textContent = `✕ Error: ${e.message}`;
                    }
                }
            });
        }

        // Q&A Bar: Send Query
        if (this.btnSend && this.inputQuery) {
            this.btnSend.addEventListener('click', () => this.submitUserQuery());
            this.inputQuery.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.submitUserQuery();
                }
            });
        }

        // Q&A Bar: Microphone Voice Input
        if (this.btnMic && this.inputQuery) {
            this.btnMic.addEventListener('click', () => this.toggleMicrophone());
        }

        // Quick Topic Chips handled by single delegated listener on this.windowEl (lines 494-505) to prevent double submits.

        // Clear Target Action
        if (this.btnClearTarget) {
            this.btnClearTarget.addEventListener('click', (e) => {
                e.preventDefault();
                this.clearTargetCreature();
            });
        }

        // Non-Modal 3D Entity Inspection Popover Close & Light-Dismiss
        if (this.inspectCloseBtn) {
            this.inspectCloseBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.dismissEntityPopover();
            });
        }
        if (typeof document !== 'undefined') {
            document.addEventListener('pointerdown', (e) => {
                const target = e.target;
                if (this.inspectPopover && !this.inspectPopover.classList.contains('hidden')) {
                    if (!this.inspectPopover.contains(target)) {
                        this.dismissEntityPopover();
                    }
                }
                if (this.windowEl && this.visible && !this.windowEl.contains(target)) {
                    const isChronicleToggle = (this.navBtn && this.navBtn.contains(target)) ||
                        (this.pauseNavBtn && this.pauseNavBtn.contains(target)) ||
                        (this.inspectPopover && this.inspectPopover.contains(target));
                    if (!isChronicleToggle) {
                        if (this.inputQuery && document.activeElement === this.inputQuery) {
                            try { this.inputQuery.blur(); } catch (_) {}
                        }
                        if (this._openedTransiently) {
                            this.preemptForGameplay('outside_click');
                        }
                    }
                }
            }, { passive: true });
        }

        // Export Actions
        if (this.btnExportJson) {
            this.btnExportJson.addEventListener('click', () => this.exportChronicle('json'));
        }
        if (this.btnExportHtml) {
            this.btnExportHtml.addEventListener('click', () => this.exportChronicle('html'));
        }

        // Import Action
        if (this.btnImport && this.fileInput) {
            this.btnImport.addEventListener('click', () => this.fileInput.click());
            this.fileInput.addEventListener('change', (e) => this.handleFileImport(e));
        }
    }

    updateAudioControlsUI() {
        if (this.btnMute) {
            this.btnMute.textContent = this.audio.enabled ? 'Audio' : 'Muted';
            this.btnMute.classList.toggle('active', this.audio.enabled);
            this.btnMute.title = this.audio.enabled ? 'Click to Mute Voice Narration' : 'Click to Enable Voice Narration';
        }
        if (this.btnSpeed) {
            this.btnSpeed.textContent = `${this.audio.speed.toFixed(2).replace(/\.00$/, '')}x`;
            this.btnSpeed.title = `Voice Speed: ${this.audio.speed}x (Click to cycle 0.75x, 0.85x, 1.0x, 1.25x, 1.5x)`;
        }
        if (this.selectSpeed && this.audio) {
            this.selectSpeed.value = String(this.audio.speed);
        }
        if (this.selectQuickVoice && this.audio && this.audio.narratorVoice) {
            this.selectQuickVoice.value = this.audio.narratorVoice;
        }
        this.updatePlayButtonUI();
    }

    getActiveRealm() {
        if (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function') {
            return window.__app.getActiveRealm();
        }
        if (this.activeChronicle && this.activeChronicle.realm) {
            return this.activeChronicle.realm;
        }
        return 'angband';
    }

    getLorekeeperTitle() {
        const realm = this.getActiveRealm();
        return (this.grounder && typeof this.grounder.getLorekeeperTitle === 'function')
            ? this.grounder.getLorekeeperTitle(realm)
            : 'Lorekeeper';
    }

    getLorekeeperName() {
        const realm = this.getActiveRealm();
        return (this.grounder && typeof this.grounder.getLorekeeperName === 'function')
            ? this.grounder.getLorekeeperName(realm)
            : 'Elder Lorekeeper';
    }

    updateTraditionBadge() {
        if (typeof document === 'undefined') return;
        const tradBadge = document.getElementById('chronicle-tradition-badge');
        if (tradBadge && this.grounder && this.grounder.TRADITIONS && this.grounder.TRADITIONS[this.tradition]) {
            const trad = this.grounder.TRADITIONS[this.tradition];
            tradBadge.textContent = trad.badge || trad.name
                .replace('The Annals of the ', '')
                .replace('The Record of ', '')
                .replace('The Red Book of ', '');
            tradBadge.title = `Literary Tradition: ${trad.name} (${this.getLorekeeperName()} • Attuned to ${this.currentHero?.race || 'Adventurer'})`;
        }
    }

    getLanguageMode() {
        const rk = this.getActiveRealm();
        if (rk !== 'hengband') return 'en';
        return (typeof window !== 'undefined' && window.__langMode) || 'en';
    }

    updateLanguageUI() {
        const rk = this.getActiveRealm();
        const lang = this.getLanguageMode();
        const narrLang = (typeof window !== 'undefined' && window.LocaleSpine && typeof window.LocaleSpine.getNarratorLanguage === 'function')
            ? window.LocaleSpine.getNarratorLanguage(rk)
            : (lang === 'jp' ? 'jp' : 'en');
        const isJp = (rk === 'hengband' && (lang === 'jp' || narrLang === 'jp'));
        if (this.audio) {
            this.audio.activeRealm = rk;
            this.audio.langMode = narrLang;
        }
        if (typeof document === 'undefined') return;
        const tradBadge = document.getElementById('chronicle-tradition-badge');
        if (tradBadge && isJp) {
            tradBadge.textContent = '五輪書・宮本武蔵';
        } else if (tradBadge) {
            this.updateTraditionBadge();
        }
        if (this.inputQuery) {
            this.inputQuery.placeholder = isJp
                ? '宮本武蔵に戦術・武具・迷宮の理を問う...'
                : `Ask ${this.getLorekeeperName()} of survival, gear, or lore...`;
        }
        if (this.btnStoryPromptTome) {
            this.btnStoryPromptTome.textContent = isJp ? '物語' : 'Tale';
        }
        if (this.quickChips && this.quickChips.length > 0) {
            const activeRealm = this.getActiveRealm();
            const jpChips = [
                { label: '薬と回復', query: '薬と回復について教えてくれ' },
                { label: '休息の心得', query: '安全な休息の方法は？' },
                { label: '通路の兵法', query: '通路での戦い方を教えてくれ' },
                { label: '城下町の店', query: '城下町の店について教えてくれ' }
            ];
            const enChips = (this.REALM_CHRONICLE_CHIPS && this.REALM_CHRONICLE_CHIPS[activeRealm])
                || (this.REALM_CHRONICLE_CHIPS && this.REALM_CHRONICLE_CHIPS.angband)
                || [
                    { label: 'Potions', query: 'How do I quaff potions and heal?' },
                    { label: 'Resting', query: 'How do I rest safely to recover HP and mana?' },
                    { label: 'Tactics', query: 'What is corridor funneling combat tactics?' },
                    { label: 'Town Shops', query: 'What do the town shops sell?' }
                ];
            this.quickChips.forEach((chip, idx) => {
                const cfg = isJp ? jpChips[idx % jpChips.length] : enChips[idx % enChips.length];
                if (cfg) {
                    chip.textContent = cfg.label;
                    chip.setAttribute('data-query', cfg.query);
                }
            });
        }
    }

    prewarmRealmOpening(realmKey = null, heroStub = null) {
        if (!this.grounder || !this.audio || this._isAudioMuted() || typeof this.audio.prewarmUtterance !== 'function') return;
        try {
            const rk = String(realmKey || this.getActiveRealm() || 'angband').toLowerCase();
            const noTownRealms = ['nethack', 'dcss', 'brogue', 'rogue', 'silq'];
            const bp = (typeof window !== 'undefined' && window.__activeRyodBlueprint) || null;
            const startsInDungeon = noTownRealms.includes(rk) || (rk === 'ryod' && bp && bp.hasTown === false);
            const evType = startsInDungeon ? 'ONBOARDING_FIRST_DESCENT' : 'ONBOARDING_TOWN_ARRIVAL';
            const stub = heroStub || this.currentHero || { name: 'Adventurer', race: 'Human', class: 'Warrior', realm: rk, depth: startsInDungeon ? 1 : 0 };
            const trad = this.grounder.getTraditionForRealm(rk, stub.race || '');
            const entry = this.grounder.generateProceduralChapter({ type: evType, priority: 'normal', isChapter: true, data: { player: stub } }, stub, trad);
            if (entry && entry.prose) {
                const narrProfile = this.grounder.resolveVoiceProfile(null, stub, evType, trad, false, rk, this.getLanguageMode());
                this.audio.prewarmUtterance(entry.prose, 'narrator', '', null, { ...(narrProfile || {}), narrator: narrProfile, engine: this.audio.ttsEngine }).catch(() => {});
            }
        } catch (_) {}
    }

    // # ROOT-CAUSE: Synchronize .is-panel-open and aria-pressed on #btn-toggle-chronicle whenever the Living Chronicle Tome opens or closes.
    showWindow(opts = null) {
        if (this.windowEl) {
            this.windowEl.classList.add('active');
            this.windowEl.classList.remove('minimized');
            if (opts && opts.fromDeathModal) this.windowEl.classList.add('chronicle-over-death');
            else this.windowEl.classList.remove('chronicle-over-death');
            if (this.btnExpand) { this.btnExpand.textContent = '−'; this.btnExpand.title = 'Minimize / Shade Tome'; }
            this.visible = true;
            if (this.navBtn) {
                this.navBtn.classList.add('active', 'is-panel-open');
                this.navBtn.setAttribute('aria-pressed', 'true');
            }
            if (this.pauseNavBtn) this.pauseNavBtn.classList.add('active');
            this.renderAllChapters();
            this.buildStoryPlaylist();
            if (this.storyPlaylist.length > 0 && typeof this.prewarmBeat === 'function') {
                this.prewarmBeat(this.storyPlaylist[this.currentBeatIndex || 0]);
            }
        }
    }

    hideWindow() {
        this._openedTransiently = false;
        if (this.inputQuery && typeof document !== 'undefined' && document.activeElement === this.inputQuery) {
            try { this.inputQuery.blur(); } catch (_) {}
        }
        if (this.windowEl) {
            this.windowEl.classList.remove('active', 'chronicle-over-death');
            this.visible = false;
            if (this.navBtn) {
                this.navBtn.classList.remove('active', 'is-panel-open');
                this.navBtn.setAttribute('aria-pressed', 'false');
            }
            if (this.pauseNavBtn) this.pauseNavBtn.classList.remove('active');
        }
    }

    toggleWindow() {
        this._openedTransiently = false;
        if (this.visible && this.windowEl && this.windowEl.classList.contains('minimized')) {
            this.windowEl.classList.remove('minimized');
            if (this.btnExpand) { this.btnExpand.textContent = '−'; this.btnExpand.title = 'Minimize / Shade Tome'; }
            return;
        }
        if (this.visible) this.hideWindow();
        else this.showWindow();
    }

    /**
     * Bulletproof reset and re-initialization of dialogue, story, and audio state
     * for a brand new character instance or newly loaded adventurer.
     */
    resetForNewCharacter(hero = null) {
        return this.startFreshChronicle(hero);
    }

    startFreshChronicle(hero) {
        const name = (hero && hero.name) ? hero.name : 'Adventurer';
        console.log(`[ChronicleManager] Bulletproof reset & starting fresh chronicle for character instance: ${name}`);

        // 1. Immediately halt all speech and audiobook playback
        this.stopStoryPlayback();
        if (this.audio) {
            this.audio.stopSpeaking();
            if (this.audio.playlist) this.audio.playlist = [];
            this.audio.isSpeaking = false;
            this.audio.isPaused = false;
        }
        this.playbackSessionId++;
        this.storyPlaylist = [];
        this.currentBeatIndex = 0;
        this.isStoryPlaying = false;
        this.lorekeeperQueryCount = 0;
        this._lastChronicleFrameSig = null;
        this._spawnTimeMs = Date.now();
        this._lastProximityPrewarmTime = 0;
        this._prewarmedPrologue = null;

        // 2. Wipe filter telemetry, combat trackers & action accumulators
        if (this.filter) this.filter.reset();
        this.lastSeenTurn = null;
        this.lastEngineTurn = null;
        this.lastSeenDepth = null;
        this.lastSeenMessages = [];
        this.unvoicedEventLedger = [];
        this.voicingHeroSnapshot = null;
        this.activeMythicVow = null;
        this.lastTriggeredEvent = null;
        this.inspectedEntity = null;
        this._lastPerilPreWarmTime = 0;
        this._lastScenePreWarmTime = 0;
        this._lastPreWarmedDepth = -1;
        this._lastPrewarmPos = null;
        this._lastRenderedChapterSig = '';
        if (this._prewarmedCreatureKeys && typeof this._prewarmedCreatureKeys.clear === 'function') this._prewarmedCreatureKeys.clear();
        this.liveHero = hero;
        this._lastCatchUpTriggerTurn = 0;
        this._lastStagingTime = 0;
        this._preWarmedDeathUrl = null;
        this._preWarmedDeathEngravingUrl = null;
        this._preWarmedDeathCtx = null;
        this._preWarmedDeathPromise = null;
        this._preWarmedDeathModel = null;
        this._lastDeathSketchUrl = null;
        this._lastDeathCtx = null;
        this._preWarmedSceneKey = null;
        this._preWarmedSceneUrl = null;
        this._preWarmedScenePromise = null;
        this._preWarmedSceneModel = null;
        this._lastActiveSketchUrl = null;
        this._lastActiveSketchCtx = null;

        // 3. Clear instance voice cache so new dungeon monsters don't inherit old mappings
        if (this.grounder && typeof this.grounder.clearInstanceVoiceRegistry === 'function') {
            this.grounder.clearInstanceVoiceRegistry();
        }

        // 4. Reset LLM utterance anti-repetition buffer & story continuity thread for new character
        if (this.llm) {
            this.llm.recentUtterances = [];
            this.llm.recentStoryThread = [];
        }
        const weaverReset = (typeof window !== 'undefined' && window.ChronicleStoryWeaver) || (typeof globalThis !== 'undefined' && globalThis.ChronicleStoryWeaver) || null;
        if (weaverReset && typeof weaverReset.reset === 'function') {
            weaverReset.reset();
        }

        // 5. Completely purge UI list, target pills, input queries and status badges
        if (this.listEl) this.listEl.innerHTML = '';
        this.clearTargetCreature();
        if (this.inputQuery) this.inputQuery.value = '';
        if (this.statusTextEl) this.statusTextEl.textContent = 'Chronicle Active';

        // 6. Initialize pristine chronicle for this character instance
        const realm = this.getActiveRealm();
        this.currentHero = hero;
        this.activeChronicle = this.store ? this.store.createNewChronicle(hero, realm) : null;
        if (this.activeChronicle) {
            this.activeChronicle.isManuallyImported = false;
            if (this.store) this.store.saveActive(this.activeChronicle, realm);
        }

        if (hero && hero.race) {
            this.currentCharacterSignature = `${hero.name || 'Hero'}_${hero.race || ''}_${hero.class || ''}`;
        } else {
            this.currentCharacterSignature = null;
        }
        this.characterDied = false;

        // 7. Attune tradition to active realm and hero race best fit
        if (this.grounder) {
            const activeR = (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband';
            this.tradition = this.grounder.getTraditionForRealm(activeR, hero?.race || '');
            if (this.audio) this.audio.setTradition(this.tradition);
            this.updateTraditionBadge();
        }

        // 8. Speculative Pre-Warming: Warm Sentence 1 of opening chapter and cache exact entry so frame 1 hits 0ms!
        if (hero && hero.race && this.grounder && this.audio && !this._isAudioMuted() && typeof this.audio.prewarmUtterance === 'function') {
            try {
                const activeR = this.getActiveRealm();
                const heroWithRealm = { ...hero, realm: activeR };
                const isDungeonStart = (typeof hero.depth === 'number' && hero.depth >= 1) || ['nethack', 'dcss', 'brogue', 'rogue', 'silq'].includes(activeR);
                const openEvType = isDungeonStart ? 'ONBOARDING_FIRST_DESCENT' : 'ONBOARDING_TOWN_ARRIVAL';
                const prologueEntry = this.grounder.generateProceduralChapter({
                    type: openEvType,
                    priority: 'normal',
                    isChapter: true,
                    data: { player: heroWithRealm }
                }, heroWithRealm, this.tradition);
                if (prologueEntry && prologueEntry.prose) {
                    this._prewarmedPrologue = { evType: openEvType, realm: activeR, entry: prologueEntry };
                    const narrProfile = this.grounder.resolveVoiceProfile(null, heroWithRealm, openEvType, this.tradition, false, activeR, this.getLanguageMode());
                    const prewarmOpts = {
                        ...(narrProfile || {}),
                        narrator: narrProfile,
                        engine: this.audio.ttsEngine
                    };
                    const sents = String(prologueEntry.prose).match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)?.map(s => s.trim()).filter(Boolean) || [prologueEntry.prose];
                    const firstUtterance = (sents.length >= 2 && prologueEntry.prose.length >= 115 && sents[0].length >= 18) ? sents[0] : prologueEntry.prose;
                    this.audio.prewarmUtterance(firstUtterance, 'narrator', '', null, prewarmOpts).catch(() => {});
                }
            } catch (_) {}
        }
    }

    async onFrame(frame) {
        if (!frame) return;

        // Track birth/setup phase transitions to force a fresh chronicle on next character
        if (frame.phase === 'birth' || frame.phase === 'setup') {
            this.characterDied = true;
            this._lastChronicleFrameSig = null;
            return;
        }

        // Only evaluate during active gameplay or death sequence (defer while 3D loading curtain is active)
        if ((frame.phase !== 'play' && frame.phase !== 'death') || !frame.player) return;
        if (frame.phase === 'play' && typeof window !== 'undefined' && window.gameSceneAssetsLoading) { this.lastFrame = frame; return; }

        const msgs = frame.messages || [];
        const lastMsgObj = msgs.length > 0 ? msgs[msgs.length - 1] : null;
        const lastMsgTxt = lastMsgObj ? (lastMsgObj.text || String(lastMsgObj)) : '';
        const frameSig = `${frame.phase}|${(frame.ui && frame.ui.context) || ''}|${frame.player.name || ''}|${frame.player.dead ? 1 : 0}|${frame.player.winner || frame.victory ? 1 : 0}|${frame.player.turn ?? frame.turn ?? 0}|${frame.player.depth ?? frame.depth ?? 0}|${frame.player.hp ?? 0}|${msgs.length}|${lastMsgTxt}`;
        if (!this.characterDied && this.activeChronicle && this._lastChronicleFrameSig === frameSig) {
            return;
        }
        this.lastFrame = frame;
        if (this._isProcessingFrame) return;
        this._lastChronicleFrameSig = frameSig;
        this._isProcessingFrame = true;

        try {
            const player = frame.player;
            const heroSig = `${player.name || 'Hero'}_${player.race || ''}_${player.class || ''}`;
            const playerTurn = (typeof player.turn === 'number') ? player.turn : null;
            const engineTurn = (typeof frame.turn === 'number') ? frame.turn : null;

            // Bulletproof Fresh Start Heuristics:
            // 1. Character died in previous life or passed through birth/setup
            // 2. Character identity (name/race/class) changed
            // 3. No active chronicle exists
            // 4. Stored chronicle does NOT match current character AND was NOT manually imported
            // 5. Turn count rewound (e.g. player restarted game with exact same character name/race/class!)
            let needsFreshStart = false;

            if (this.characterDied) {
                needsFreshStart = true;
            } else if (this.currentCharacterSignature && this.currentCharacterSignature !== heroSig) {
                needsFreshStart = true;
            } else if (!this.activeChronicle) {
                needsFreshStart = true;
            } else if (!this.activeChronicle.isManuallyImported && this.store && !this.store.isMatchingHero(this.activeChronicle, player)) {
                needsFreshStart = true;
            } else if (playerTurn !== null && this.lastSeenTurn !== null && playerTurn < this.lastSeenTurn && playerTurn <= 15) {
                // Turn counter rewound to early game: undeniably a new character run
                needsFreshStart = true;
            } else if (engineTurn !== null && this.lastEngineTurn !== null && engineTurn < this.lastEngineTurn && engineTurn <= 15) {
                needsFreshStart = true;
            }

            if (needsFreshStart) {
                this.startFreshChronicle(player);
            } else {
                // Picking up where we are at for this active character instance
                if (!this.currentCharacterSignature) {
                    this.currentCharacterSignature = heroSig;
                }
                this.currentHero = player;
                // Populate UI if currently blank but chapters exist in active chronicle
                if (this.listEl && this.listEl.children && this.listEl.children.length === 0 && this.activeChronicle && this.activeChronicle.chapters && this.activeChronicle.chapters.length > 0) {
                    this.renderAllChapters();
                }
            }

            if (playerTurn !== null) this.lastSeenTurn = playerTurn;
            if (engineTurn !== null) this.lastEngineTurn = engineTurn;

            // Auto-attune literary tradition based on active realm and character race best fit
            if (this.grounder) {
                const realm = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband';
                const bestTradition = this.grounder.getTraditionForRealm(realm, frame.player?.race || '');
                if (this.tradition !== bestTradition) {
                    this.tradition = bestTradition;
                    if (this.audio) this.audio.setTradition(bestTradition);
                    this.updateTraditionBadge();
                }
            }

            // Cache live message stream for real-time combat awareness in direct conversations
            this.lastSeenMessages = frame.messages || [];

            // Drain sequential events for this frame (up to 6 events per turn)
            let drained = 0;
            let rawEv = this.filter.evaluate(frame);
            const rawEvents = [];
            while (rawEv && drained < 6) {
                drained++;
                rawEvents.push(rawEv);
                rawEv = this.filter.evaluate(frame);
            }

            // Same-Turn Scene Coalescing:
            // If ONBOARDING_FIRST_DESCENT (or FLOOR_DESCEND) and LEVEL_FEELING occur in the same frame,
            // fold feelingText into the descent event so only ONE cohesive passage is rendered and spoken!
            const descentEv = rawEvents.find(e => e.type === 'ONBOARDING_FIRST_DESCENT' || e.type === 'FLOOR_DESCEND' || e.type === 'FLOOR_CHANGE');
            const feelingIdx = rawEvents.findIndex(e => e.type === 'LEVEL_FEELING');
            if (descentEv && feelingIdx !== -1) {
                const feelEv = rawEvents[feelingIdx];
                descentEv.data = descentEv.data || {};
                if (feelEv.data && feelEv.data.feelingText) {
                    descentEv.data.feelingText = feelEv.data.feelingText;
                }
                rawEvents.splice(feelingIdx, 1);
            }

            // Hero Death: Ultimate terminal priority — immediately cuts off prior speech and speaks Requiem
            const deathEv = rawEvents.find(e => e.type === 'HERO_DEATH');
            if (deathEv) {
                const deathEntry = this.processEvent(deathEv, frame, false);
                this.characterDied = true;
                if (this.audio) {
                    this.audio.stopSpeaking();
                }
                this.unvoicedEventLedger = [];
                this.voicingHeroSnapshot = null;

                if (this.audio && this.audio.enabled && deathEntry) {
                    const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, frame.player, 'HERO_DEATH', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
                    const speakOpts = {
                        narrator: narrProfile,
                        engine: this.audio.ttsEngine,
                        seamless: false
                    };
                    this.audio.speak(deathEntry.prose, deathEntry.dialogue, null, null, 0, speakOpts);
                    this._highlightActiveCard(deathEntry);
                }
                return;
            }

            // Cache live hero state for ongoing catch-up evaluations & background sketch pre-warming
            this.liveHero = frame.player;
            this.maybeAutoTriggerSceneSketch({ type: 'FRAME_TICK' }, null, frame);

            // If audio is disabled or manual story playlist is active, record milestones + primary chapter card silently
            if (!this.audio || !this.audio.enabled || this.isStoryPlaying) {
                if (rawEvents.length > 0) {
                    const isMilestone = (ev) => Boolean(ev && /^(UNIQUE_SLAIN|LEVEL_UP|ARTIFACT_AWAKENING|FLOOR_CHANGE|FLOOR_DESCEND|HERO_VICTORY)$/.test(ev.type));
                    const primaryEv = rawEvents.find(e => e.isChapter !== false) || rawEvents[rawEvents.length - 1];
                    const recorded = new Set();
                    for (const ev of rawEvents) {
                        if (isMilestone(ev) && !recorded.has(ev)) {
                            recorded.add(ev);
                            this.processEvent(ev, frame, false);
                        }
                    }
                    if (primaryEv && !recorded.has(primaryEv)) {
                        this.processEvent(primaryEv, frame, false);
                    }
                }
                return;
            }

            const eventDepth = (frame.map && typeof frame.map.depth === 'number') ? frame.map.depth : (frame.player?.depth ?? 0);
            const eventPushTs = Date.now();

            // Dynamic Voice Handoff & Story Catch-Up Gate (Zero Duplicate Cards):
            // 1. If audio is idle (!isSpeaking && !isStaging):
            //    - If multiple events occurred in the same frame (e.g. altar + kill + level-up),
            //      coalesce them into one unified chapter beat or pick the primary chapter and buffer the rest WITHOUT rendering duplicate cards.
            // 2. If audio IS speaking or staging:
            //    - Buffer incoming events into unvoicedEventLedger WITHOUT calling processEvent() yet,
            //      preventing duplicate cards from being rendered twice!
            if (!this.audio.isSpeaking && !this.audio.isStaging && !this.audio.isProcessingSpeechQueue) {
                if (rawEvents.length > 0) {
                    // Check if we have a multi-event combat/level-up/shrine combo in this single turn
                    const hasMultipleStoryEvents = rawEvents.length >= 2 && !rawEvents.some(e => e.type === 'ONBOARDING_TOWN_ARRIVAL' || e.type === 'ONBOARDING_FIRST_DESCENT' || e.type === 'STORE_PURCHASE');
                    if (hasMultipleStoryEvents) {
                        for (const ev of rawEvents) {
                            this.updateArcState(ev, frame);
                            this.unvoicedEventLedger.push({
                                event: ev,
                                entry: null,
                                turn: playerTurn,
                                depth: eventDepth,
                                timestamp: eventPushTs,
                                player: snapshotHeroVitals(frame.player)
                            });
                        }
                        this.triggerCatchUpBeat(frame.player);
                    } else {
                        const bestEv = rawEvents.find(e => e.isChapter !== false) ||
                                       rawEvents.find(e => e.type === 'STORE_PURCHASE') ||
                                       rawEvents.find(e => e.type === 'COMBAT_EPISODE' || e.type === 'UNIQUE_SLAIN' || (e.type === 'COMBAT_EXCHANGE' && e.data?.kills?.length > 0)) ||
                                       rawEvents[rawEvents.length - 1];

                        const bestEntry = this.processEvent(bestEv, frame, false);
                        if (bestEntry) {
                            this.voicingHeroSnapshot = snapshotHeroVitals(frame.player);
                            this.unvoicedEventLedger = [];

                            for (const ev of rawEvents) {
                                if (ev !== bestEv) {
                                    this.updateArcState(ev, frame);
                                    this.unvoicedEventLedger.push({
                                        event: ev,
                                        entry: null,
                                        turn: playerTurn,
                                        depth: eventDepth,
                                        timestamp: eventPushTs,
                                        player: snapshotHeroVitals(frame.player)
                                    });
                                }
                            }

                            const eventType = bestEv.type || '';
                            const activeRealm = this.getActiveRealm();
                            const langMode = this.getLanguageMode();
                            const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, frame.player, eventType, this.tradition, false, activeRealm, langMode) : null;
                            let dVoiceProfile = null;
                            if (bestEntry.dialogue && this.grounder) {
                                const speakerEntity = bestEv.monster || { name: bestEntry.dialogue.speaker };
                                dVoiceProfile = bestEntry.dialogue.voiceProfile || this.grounder.resolveVoiceProfile(speakerEntity, frame.player, eventType, this.tradition, false, activeRealm, langMode);
                                bestEntry.dialogue.voiceProfile = dVoiceProfile;
                            }
                            const speakOpts = {
                                narrator: narrProfile,
                                engine: this.audio.ttsEngine,
                                seamless: true
                            };
                            this.audio.speak(bestEntry.prose, bestEntry.dialogue, null, null, 0, speakOpts);
                            this._highlightActiveCard(bestEntry);
                        }
                    }
                } else if (this.unvoicedEventLedger && this.unvoicedEventLedger.length > 0) {
                    this.triggerCatchUpBeat(frame.player);
                }
            } else {
                // Audio is currently speaking or staging: buffer events WITHOUT rendering premature duplicate DOM cards!
                if (rawEvents.length > 0) {
                    for (const ev of rawEvents) {
                        this.updateArcState(ev, frame);
                        this.unvoicedEventLedger.push({
                            event: ev,
                            entry: null,
                            turn: playerTurn,
                            depth: eventDepth,
                            timestamp: eventPushTs,
                            player: snapshotHeroVitals(frame.player)
                        });
                    }
                }
                this.evaluateCatchUp(frame.player);
            }
            this._speculativePrewarmProximity(frame);
        } finally {
            this._isProcessingFrame = false;
        }
    }

    /**
     * Proximity Speculative Pre-Warming:
     * Throttled to once per 30s when audio is completely idle to prevent TTS request storms.
     */
    _speculativePrewarmProximity(frame) {
        if (!frame || !frame.player || !this.audio || this._isAudioMuted() || this.audio.isSpeaking || this.audio.isStaging || this.audio.isProcessingSpeechQueue || typeof this.audio.prewarmUtterance !== 'function' || !this.grounder) {
            return;
        }
        const now = Date.now();
        if (this._spawnTimeMs && (now - this._spawnTimeMs < 10000)) {
            return;
        }
        const hero = frame.player;
        if (hero.x === undefined || hero.y === undefined) return;

        // Check if player or monsters moved since last check
        const posSig = `${hero.x}_${hero.y}`;
        if (this._lastPrewarmPos === posSig || (now - (this._lastProximityPrewarmTime || 0) < 30000)) {
            return;
        }
        this._lastPrewarmPos = posSig;
        this._lastProximityPrewarmTime = now;

        // Gather candidates within 3.5 tiles
        let nearestMonster = null;
        let minDist = 3.5;

        if (Array.isArray(frame.monsters)) {
            for (const m of frame.monsters) {
                if (m && m.name && m.x !== undefined && m.y !== undefined) {
                    const dist = Math.hypot(m.x - hero.x, m.y - hero.y);
                    if (dist < minDist) {
                        minDist = dist;
                        nearestMonster = m;
                    }
                }
            }
        } else if (this.dungeon && this.dungeon.monsters) {
            for (const ent of this.dungeon.monsters.values()) {
                const md = ent.monsterData;
                if (md && md.name && md.x !== undefined && md.y !== undefined) {
                    const dist = Math.hypot(md.x - hero.x, md.y - hero.y);
                    if (dist < minDist) {
                        minDist = dist;
                        nearestMonster = md;
                    }
                }
            }
        }

        if (!nearestMonster) return;

        // Throttle per-creature prewarm
        this._prewarmedCreatureKeys = this._prewarmedCreatureKeys || new Map();
        const creatureKey = `${nearestMonster.name}_${nearestMonster.glyph || ''}`;
        const lastPrewarmed = this._prewarmedCreatureKeys.get(creatureKey) || 0;
        if (now - lastPrewarmed < 45000) return; // don't re-prewarm same creature type within 45s
        this._prewarmedCreatureKeys.set(creatureKey, now);

        try {
            const stateObj = this.grounder.resolveCreatureState(nearestMonster, this.lastSeenMessages);
            const res = this.grounder.resolveCreatureEncounter(
                nearestMonster,
                hero,
                this.lastSeenMessages,
                nearestMonster._interactTurn || 1,
                '',
                this.getActiveRealm(),
                this.getLanguageMode(),
                { dryRun: true }
            );
            if (!res) return;

            nearestMonster._prewarmedEncounter = res;
            nearestMonster._prewarmedState = nearestMonster.state || stateObj.state;

            const cVoiceProfile = this.grounder.resolveVoiceProfile(
                nearestMonster,
                hero,
                stateObj.state,
                this.tradition,
                false,
                this.getActiveRealm(),
                this.getLanguageMode()
            );

            const narrProfile = this.grounder.resolveVoiceProfile(
                null,
                hero,
                stateObj.state,
                this.tradition,
                false,
                this.getActiveRealm(),
                this.getLanguageMode()
            );

            if (res.prose) {
                const nOpts = {
                    ...(narrProfile || {}),
                    narrator: narrProfile,
                    voice: narrProfile?.edgeVoice || '',
                    geminiVoice: narrProfile?.geminiVoice || 'Enceladus',
                    pitch: narrProfile?.pitch || '',
                    rate: narrProfile?.rate || '',
                    emotion: narrProfile?.emotion || '',
                    gender: narrProfile?.gender || 'male',
                    engine: this.audio.ttsEngine || 'gemini'
                };
                this.audio.prewarmUtterance(res.prose, 'narrator', '', null, nOpts).catch(() => {});
            }

            if (res.text && !res.isNoise) {
                const dOpts = {
                    ...(cVoiceProfile || {}),
                    voice: cVoiceProfile?.edgeVoice || '',
                    geminiVoice: cVoiceProfile?.geminiVoice || 'Fenrir',
                    directorNote: cVoiceProfile?.directorNote || '',
                    geminiTag: cVoiceProfile?.geminiTag || '',
                    pitch: cVoiceProfile?.pitch || '',
                    rate: cVoiceProfile?.rate || '',
                    emotion: cVoiceProfile?.emotion || '',
                    gender: cVoiceProfile?.gender || '',
                    engine: this.audio.ttsEngine || 'gemini'
                };
                this.audio.prewarmUtterance(res.text, 'creature', nearestMonster.name, cVoiceProfile?.geminiVoice || null, dOpts).catch(() => {});
            }
        } catch (_) {}
    }

    onAudioPlaybackEnded() {
        this._isInteractiveVoiceActive = false;
        this._updateCardStates();
        this.updatePlayButtonUI();
        if (this.statusTextEl && this.storyPlaylist && this.storyPlaylist.length > 0) {
            const beatNum = (typeof this.currentBeatIndex === 'number' && this.currentBeatIndex >= 0) ? this.currentBeatIndex + 1 : this.storyPlaylist.length;
            this.statusTextEl.textContent = `✓ Passage ${beatNum} of ${this.storyPlaylist.length}`;
        }
        if (!this.audio || !this.audio.enabled || this.isStoryPlaying) return;
        if (this.unvoicedEventLedger && this.unvoicedEventLedger.length > 0) {
            this.triggerCatchUpBeat(this.liveHero);
        }
    }

    _pruneUnvoicedLedger(curPlayer) {
        if (!Array.isArray(this.unvoicedEventLedger) || this.unvoicedEventLedger.length === 0) return;
        const now = Date.now();
        const curDepth = (curPlayer && typeof curPlayer.depth === 'number')
            ? curPlayer.depth
            : ((this.lastFrame && this.lastFrame.map && typeof this.lastFrame.map.depth === 'number') ? this.lastFrame.map.depth : null);
        this.unvoicedEventLedger = this.unvoicedEventLedger.filter(item => {
            if (!item || !item.event) return false;
            const isMilestone = /^(UNIQUE_SLAIN|LEVEL_UP|ARTIFACT_AWAKENING|FLOOR_CHANGE|FLOOR_DESCEND|HERO_VICTORY|HERO_DEATH)$/.test(item.event.type || '');
            if (isMilestone) return true;
            if (typeof item.timestamp === 'number' && (now - item.timestamp) > 6000) return false;
            if (typeof curDepth === 'number' && typeof item.depth === 'number' && item.depth !== curDepth) return false;
            return true;
        });
    }

    evaluateCatchUp(player) {
        if (!this.audio || !this.audio.enabled || this.isStoryPlaying) return;
        const curPlayer = player || this.liveHero || this.currentHero;
        this._pruneUnvoicedLedger(curPlayer);
        if (!this.unvoicedEventLedger || this.unvoicedEventLedger.length === 0) return;
        if (!curPlayer) return;

        // Metric extraction across unvoiced ledger: routine combat strikes must NEVER be treated as kills or speech preemption
        const events = this.unvoicedEventLedger.map(item => item.event).filter(Boolean);
        const hasKill = events.some(ev => ev.type === 'UNIQUE_SLAIN' || ev.type === 'MONSTER_DIES' || ev.type === 'COMBAT_EPISODE' || (ev.data?.kills && ev.data.kills.length > 0));
        const hasUniqueSpotted = events.some(ev => ev.type === 'UNIQUE_SPOTTED' || ev.type === 'LEVEL_UP' || ev.type === 'SPELL_LEARNED' || ev.type === 'ARTIFACT_AWAKENING' || ev.type === 'SACRED_SHRINE');
        const hasPotionOrHeal = events.some(ev => ev.type === 'POTION_QUAFFED' || ev.type === 'HEALING_DRAUGHT' || ev.type === 'NOTABLE_ACTION' || (ev.data?.item && ev.data.item.toLowerCase().includes('potion')));
        const hasSpellCast = events.some(ev => ev.data?.attackMedium && (ev.data.attackMedium.type === 'spell' || ev.data.attackMedium.method === 'spell'));
        const hasMajorAffliction = events.some(ev => ev.type === 'PLAYER_STATUS' || ev.type === 'ENVIRONMENTAL_NOTICE' || ev.type === 'COMPANION_ACTION');
        const curHp = curPlayer.hp ?? curPlayer.chp ?? 1;
        const maxHp = curPlayer.hp_max ?? curPlayer.mhp ?? 1;
        const hpPct = curHp / maxHp;
        const inMortalPeril = hpPct < 0.35;

        let significantHpDrop = false;
        const snapChp = this.voicingHeroSnapshot ? (this.voicingHeroSnapshot.hp ?? this.voicingHeroSnapshot.chp) : null;
        if (typeof snapChp === 'number') {
            const hpDelta = snapChp - curHp;
            if (hpDelta >= Math.max(15, maxHp * 0.25)) {
                significantHpDrop = true;
            }
        }

        const isUrgent = hasKill || inMortalPeril || hasUniqueSpotted || hasPotionOrHeal || hasSpellCast || hasMajorAffliction || significantHpDrop;
        const isBacklogDense = this.unvoicedEventLedger.length >= 2;

        const now = Date.now();
        if (this.audio.isSpeaking || this.audio.isStaging || this.audio.isProcessingSpeechQueue) {
            // While audio is actively speaking, ONLY true mortal peril (<= 30% HP) preempts the narrator mid-sentence!
            // Do NOT fire speculative prewarm requests on every intermediate turn while speaking (prevents TTS request storms).
            if (inMortalPeril && hpPct <= 0.30) {
                if (this._lastStagingTime && (now - this._lastStagingTime < 2500)) return;
                this._lastStagingTime = now;
                this.triggerCatchUpBeat(curPlayer);
                return;
            }
            return;
        } else {
            // Audio is idle: if any worthy event is waiting in the ledger, voice it smoothly now
            if (this.unvoicedEventLedger.length === 0) return;
            if (this._lastStagingTime && (now - this._lastStagingTime < 400)) return;
            this._lastStagingTime = now;
            this.triggerCatchUpBeat(curPlayer);
        }
    }

    _prewarmPendingCatchUp(player) {
        if (!this.audio || this._isAudioMuted() || typeof this.audio.prewarmUtterance !== 'function' || !this.grounder) return;
        this._pruneUnvoicedLedger(player);
        if (!this.unvoicedEventLedger || this.unvoicedEventLedger.length === 0) return;
        try {
            const events = this.unvoicedEventLedger.map(item => item.event).filter(Boolean);
            if (events.length === 0) return;
            const preview = this.grounder.generateCatchUpBeat(events, this.voicingHeroSnapshot, player, this.tradition, { dryRun: true });
            if (preview && preview.prose) {
                const narrProfile = this.grounder.resolveVoiceProfile(null, player, 'CATCH_UP', this.tradition, false, this.getActiveRealm(), this.getLanguageMode());
                this.audio.prewarmUtterance(preview.prose, 'narrator', '', null, {
                    ...(narrProfile || {}),
                    narrator: narrProfile,
                    engine: this.audio.ttsEngine || 'gemini'
                }).catch(() => {});
            }
        } catch (_) {}
    }

    triggerCatchUpBeat(player) {
        const curPlayer = player || this.liveHero || this.currentHero;
        this._pruneUnvoicedLedger(curPlayer);
        if (!this.unvoicedEventLedger || this.unvoicedEventLedger.length === 0 || this.isStoryPlaying) return;
        if (!curPlayer) return;

        // Calculate skipped action summary before flushing ledger
        const ledgerSummary = this.getLedgerSummary();

        // If audio was actively speaking or staging during a mortal-peril emergency, mark beat handoff quietly
        if (this.audio && (this.audio.isSpeaking || this.audio.isStaging || this.audio.isProcessingSpeechQueue)) {
            this.markCurrentBeatInterrupted('catchup', ledgerSummary);
        }

        const ledgerItems = this.unvoicedEventLedger.slice();
        this.unvoicedEventLedger = [];

        const events = ledgerItems.map(item => item.event).filter(Boolean);
        if (events.length === 0) return;

        // Ground-truth Tolkien saga prose synthesis
        const catchUpEntry = this.grounder.generateCatchUpBeat(
            events,
            this.voicingHeroSnapshot,
            curPlayer,
            this.tradition
        );

        if (!catchUpEntry || !catchUpEntry.prose) return;

        const weaver = (typeof window !== 'undefined' && window.ChronicleStoryWeaver) || (typeof globalThis !== 'undefined' && globalThis.ChronicleStoryWeaver) || null;
        if (weaver && typeof weaver.shouldSuppressDuplicateProse === 'function' && weaver.shouldSuppressDuplicateProse(catchUpEntry.prose)) {
            this.voicingHeroSnapshot = snapshotHeroVitals(curPlayer);
            this._lastCatchUpTriggerTurn = curPlayer.turn || 0;
            return;
        }

        // Coalesce: mark unvoiced intermediate fragment chapters as coalesced without deleting DOM nodes (no layout jump!)
        // and prune superseded entries from storyPlaylist so ▶ Play never voices hidden fragments!
        if (this.activeChronicle && Array.isArray(this.activeChronicle.chapters) && ledgerItems.length > 0) {
            const supersededNums = new Set(
                ledgerItems
                    .map(item => item.entry && item.entry.chapter_num)
                    .filter(num => typeof num === 'number')
            );
            if (supersededNums.size > 0) {
                this.activeChronicle.chapters = this.activeChronicle.chapters.filter(ch => !supersededNums.has(ch.chapter_num));
                if (Array.isArray(this.storyPlaylist) && this.storyPlaylist.length > 0) {
                    this.storyPlaylist = this.storyPlaylist.filter(b => !supersededNums.has(b.chapterNum));
                    if (typeof this.currentBeatIndex === 'number' && this.currentBeatIndex >= this.storyPlaylist.length) {
                        this.currentBeatIndex = Math.max(0, this.storyPlaylist.length - 1);
                    }
                }
                if (this.listEl && typeof this.listEl.querySelectorAll === 'function') {
                    const blocks = this.listEl.querySelectorAll('.flowing-paragraph-block');
                    for (const b of blocks) {
                        const cNum = Number(b.getAttribute && b.getAttribute('data-chapter-num'));
                        if (supersededNums.has(cNum) && b.classList) {
                            b.classList.add('is-coalesced-into-epoch');
                            if (typeof b.removeAttribute === 'function') {
                                b.removeAttribute('data-beat-index');
                            }
                            b.classList.remove('narrating-active', 'is-playing', 'is-paused', 'narrating-selected');
                        }
                    }
                    this._syncPlaylistDomIndices();
                }
            }
        }

        // Append to active chronicle store & render to UI
        this.store.appendChapter(this.activeChronicle, catchUpEntry);
        this.renderStoryEntry(catchUpEntry, true);

        // Update snapshot to current player state
        this.voicingHeroSnapshot = snapshotHeroVitals(curPlayer);
        this._lastCatchUpTriggerTurn = curPlayer.turn || 0;

        // Stage for seamless playback (zero overlap guaranteed)
        if (this.audio && this.audio.enabled) {
            const activeRealm = this.getActiveRealm();
            const langMode = this.getLanguageMode();
            const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, curPlayer, 'CATCH_UP', this.tradition, false, activeRealm, langMode) : null;
            let dVoiceProfile = null;
            if (catchUpEntry.dialogue && this.grounder) {
                const speakerEntity = { name: catchUpEntry.dialogue.speaker };
                dVoiceProfile = this.grounder.resolveVoiceProfile(speakerEntity, curPlayer, 'CATCH_UP', this.tradition, false, activeRealm, langMode);
                catchUpEntry.dialogue.voiceProfile = dVoiceProfile;
            }

            const speakOpts = {
                narrator: narrProfile,
                engine: this.audio.ttsEngine,
                seamless: true
            };

            this.audio.speak(catchUpEntry.prose, catchUpEntry.dialogue, null, null, 0, speakOpts);
            this._highlightActiveCard(catchUpEntry);
        } else if (!this.isStoryPlaying && (!this.audio || !this.audio.isSpeaking)) {
            this.currentBeatIndex = this.storyPlaylist.length - 1;
            this._updateCardStates();
        }
    }

    _highlightActiveCard(entry) {
        if (!this.listEl || !entry) return;
        const chNum = entry.chapter_num;
        const pIdx = (entry.pIndex !== undefined && entry.pIndex !== null) ? entry.pIndex : 0;

        let foundIdx = -1;
        if (this.storyPlaylist && this.storyPlaylist.length > 0) {
            foundIdx = this.storyPlaylist.findIndex(b => b.chapterNum === chNum && b.pIndex === pIdx);
            if (foundIdx === -1) {
                foundIdx = this.storyPlaylist.length - 1;
            }
        }
        if (foundIdx >= 0) {
            this.currentBeatIndex = foundIdx;
        }

        this._updateCardStates();
        this.updatePlayButtonUI();

        const activeEl = (foundIdx >= 0 ? document.querySelector(`[data-beat-index="${foundIdx}"]`) : null) ||
                         document.getElementById(`chronicle-beat-${chNum}-${pIdx}`) ||
                         document.querySelector(`[data-chapter-num="${chNum}"]`);
        if (activeEl) {
            activeEl.classList.add('narrating-active', 'is-playing');
            if (this.scrollEl) {
                activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }

        if (this.statusTextEl && this.storyPlaylist && this.storyPlaylist.length > 0) {
            this.statusTextEl.textContent = `▶ Voicing passage ${this.currentBeatIndex + 1} of ${this.storyPlaylist.length}`;
        }
    }

    updateArcState(event, frame) {
        if (!this.activeChronicle || !event) return null;
        if (!this.activeChronicle.arcState) {
            this.activeChronicle.arcState = {
                realmQuestStage: 1,
                nemeses: {},
                signatureArmament: null,
                signatureMagic: null,
                delveScars: [],
                maxDepthReached: 0
            };
        }
        const arc = this.activeChronicle.arcState;
        if (!arc.nemeses) arc.nemeses = {};
        if (!Array.isArray(arc.delveScars)) arc.delveScars = [];
        if (!Array.isArray(arc.activeThreads)) arc.activeThreads = [];
        const player = (frame && frame.player) || this.currentHero || {};
        const depth = typeof player.depth === 'number' ? player.depth : 0;
        if (depth > (arc.maxDepthReached || 0)) {
            arc.maxDepthReached = depth;
        }
        const realm = this.getActiveRealm();
        if (realm === 'silq') {
            arc.realmQuestStage = depth >= 20 ? 4 : (depth >= 12 ? 3 : (depth >= 4 ? 2 : 1));
        } else {
            arc.realmQuestStage = depth >= 90 ? 4 : (depth >= 50 ? 3 : (depth >= 15 ? 2 : 1));
        }

        const data = event.data || {};
        if (data.attackMedium) {
            if (data.attackMedium.method === 'spell' || data.attackMedium.type === 'spell') {
                if (data.attackMedium.name) arc.signatureMagic = data.attackMedium.name;
            } else if (data.attackMedium.name && data.attackMedium.name !== 'unarmed') {
                arc.signatureArmament = data.attackMedium.name;
            }
        } else if (player.weapon_item) {
            arc.signatureArmament = String(player.weapon_item).replace(/\s*\([^)]*\)/g, '').trim();
        }

        const mName = data.monsterName || (event.monster && event.monster.name) || '';
        if (mName && (event.type === 'UNIQUE_SPOTTED' || event.type === 'UNIQUE_SLAIN' || event.type === 'COMBAT_EPISODE')) {
            const entry = arc.nemeses[mName] || { encounters: 0, slain: false, lastDepth: depth };
            entry.encounters += 1;
            entry.lastDepth = depth;
            if (event.type === 'UNIQUE_SLAIN') entry.slain = true;
            arc.nemeses[mName] = entry;
        }

        const curHp = player.hp ?? player.chp ?? 1;
        const maxHp = player.hp_max ?? player.mhp ?? 1;
        if (maxHp > 0 && (curHp / maxHp) <= 0.25 && arc.delveScars.length < 8) {
            const scar = `Survived mortal peril at ${depth * 50}ft`;
            if (!arc.delveScars.includes(scar)) arc.delveScars.push(scar);
        }
        return arc;
    }

    formatArcSummary() {
        const arc = this.activeChronicle && this.activeChronicle.arcState;
        if (!arc) return '';
        const parts = [`QuestStage ${arc.realmQuestStage}/4`];
        if (arc.signatureArmament) parts.push(`Armament: ${arc.signatureArmament}`);
        if (arc.signatureMagic) parts.push(`Magic: ${arc.signatureMagic}`);
        const nemesisNames = Object.keys(arc.nemeses || {});
        if (nemesisNames.length > 0) {
            const latest = nemesisNames[nemesisNames.length - 1];
            const n = arc.nemeses[latest];
            parts.push(`Nemesis: ${latest} (${n.slain ? 'slain' : `clashed ${n.encounters}x`})`);
        }
        return parts.join(', ');
    }

    processEvent(event, frame, shouldSpeak = true) {
        if (!event || !frame) return null;

        this.lastTriggeredEvent = event;

        // Update NarrativeArcTracker state across turns & attach summary
        const arcState = this.updateArcState(event, frame);
        if (arcState) {
            event.arcState = arcState;
            event.arcSummary = this.formatArcSummary();
        }

        // Instant Ground-Truth Procedural Synthesis (0ms latency):
        // Reuse pre-warmed opening entry if event/realm match so sentence 1 hits cached audio immediately.
        const activeRealmForPrologue = this.getActiveRealm();
        let entry = null;
        if (this._prewarmedPrologue && event && this._prewarmedPrologue.evType === event.type && this._prewarmedPrologue.realm === activeRealmForPrologue) {
            entry = this._prewarmedPrologue.entry;
            this._prewarmedPrologue = null;
        } else {
            entry = this.grounder.generateProceduralChapter(event, frame.player, this.tradition);
        }
        if (!entry) return null;
        if (event && event.type !== 'HERO_DEATH' && entry.prose) {
            const weaver = (typeof window !== 'undefined' && window.ChronicleStoryWeaver) || (typeof globalThis !== 'undefined' && globalThis.ChronicleStoryWeaver) || null;
            if (weaver && typeof weaver.shouldSuppressDuplicateProse === 'function' && weaver.shouldSuppressDuplicateProse(entry.prose)) {
                return null;
            }
        }
        entry.event = event;

        // Append to rolling story & render
        this.store.appendChapter(this.activeChronicle, entry);
        this.renderStoryEntry(entry, true);

        // Automatically trigger a Tome Sketch on peak Humor, Horror, or Humor+Horror scenes
        this.maybeAutoTriggerSceneSketch(event, entry, frame);

        // Speak aloud if audio is unmuted (respects isNoise for non-vocal creatures)
        if (shouldSpeak && this.audio && !this._isAudioMuted()) {
            const isDeath = (event && event.type === 'HERO_DEATH');
            if (isDeath && this.audio.isSpeaking) {
                this.audio.stopSpeaking();
            }
            const activeRealm = this.getActiveRealm();
            const langMode = this.getLanguageMode();
            const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, frame.player, event.type, this.tradition, false, activeRealm, langMode) : null;
            let dVoiceProfile = null;
            if (entry.dialogue && this.grounder) {
                const speakerEntity = event.monster || { name: entry.dialogue.speaker };
                dVoiceProfile = entry.dialogue.voiceProfile || this.grounder.resolveVoiceProfile(speakerEntity, frame.player, event.type, this.tradition, false, activeRealm, langMode);
                entry.dialogue.voiceProfile = dVoiceProfile;
            }
            const speakOpts = {
                narrator: narrProfile,
                engine: this.audio.ttsEngine,
                seamless: !isDeath
            };
            this.audio.speak(entry.prose, entry.dialogue, null, null, 0, speakOpts);

            this._highlightActiveCard(entry);
        } else if (!this.isStoryPlaying && (!this.audio || !this.audio.isSpeaking)) {
            this.currentBeatIndex = this.storyPlaylist.length - 1;
            this._updateCardStates();
        }

        return entry;
    }

    maybeAutoTriggerSceneSketch(event, entry, frame) {
        if (!frame || !frame.player) return;
        const p = frame.player;
        if (p.dead || p.winner) return;
        const hp = Number(p.hp ?? 0);
        const mhp = Math.max(1, Number(p.hp_max ?? p.mhp ?? 1));
        const hpRatio = hp / mhp;
        const now = Date.now();
        const visibleHostiles = Array.isArray(frame.monsters)
            ? frame.monsters.filter(m => m && m.visible !== false && !(m.isPet || m.pet || m.friendly || m.tame))
            : [];
        const hasDangerousFoe = visibleHostiles.some(m => Boolean(m.unique || m.boss || /dragon|balrog|lich|nazgul|demon|vampire|wraith|troll|ogre|giant|hound|lord|king|queen|prince/i.test(m.name || '')));
        // Pre-warm YASD death sketch proactively at <= 65% HP or when a dangerous/unique foe is in sight (35s cooldown) so sudden lethal hits have a 0ms ready illustration
        let firedDeathPreWarm = false;
        if (hp > 0 && (hpRatio <= 0.65 || hasDangerousFoe)) {
            if (!this._lastPerilPreWarmTime || (now - this._lastPerilPreWarmTime > 35000)) {
                this._lastPerilPreWarmTime = now;
                firedDeathPreWarm = true;
                this.preWarmDeathSketch(frame, event || entry);
            }
        }
        // Background pre-warm active scene sketch on depth transition or boss encounter (45s cooldown) — mutually exclusive with death pre-warm on the same turn
        const depth = Number(p.depth ?? 0);
        const evType = String((event && event.type) || '').toUpperCase();
        const isNotableScene = (this._lastPreWarmedDepth !== depth) ||
            hasDangerousFoe ||
            evType.includes('UNIQUE') || evType.includes('BOSS') || evType.includes('DEPTH') || evType.includes('ARTIFACT');
        if (!firedDeathPreWarm && isNotableScene && (!this._lastScenePreWarmTime || (now - this._lastScenePreWarmTime > 45000))) {
            this._lastPreWarmedDepth = depth;
            this._lastScenePreWarmTime = now;
            this.preWarmActiveSceneSketch(frame, entry || event);
        }
    }

    renderAllChapters() {
        if (!this.listEl) return;
        const chapters = (this.activeChronicle && Array.isArray(this.activeChronicle.chapters)) ? this.activeChronicle.chapters : [];
        const sig = chapters.map(ch => `${ch.chapter_num || ''}:${ch.isDeath ? 1 : 0}:${(ch.paragraphs && ch.paragraphs.length) || 1}:${(ch.prose || (ch.paragraphs && ch.paragraphs[0] && ch.paragraphs[0].prose) || '').length}`).join('|');
        if (this._lastRenderedChapterSig === sig && this.listEl.children && this.listEl.children.length > 0) return;
        this._lastRenderedChapterSig = sig;
        this.listEl.replaceChildren();
        this.storyPlaylist = [];
        if (!chapters.length) return;

        for (const ch of chapters) {
            if (ch.paragraphs && ch.paragraphs.length > 0) {
                ch.paragraphs.forEach((p, pIdx) => {
                    this.renderStoryEntry({
                        ...ch,
                        ...p,
                        isDeath: Boolean(ch.isDeath || p.isDeath || ch.type === 'HERO_DEATH'),
                        type: p.type || ch.type,
                        title: p.title || ch.title,
                        depth: p.depth !== undefined ? p.depth : ch.depth,
                        chapter_num: ch.chapter_num,
                        pIndex: pIdx
                    }, false);
                });
            } else if (ch.prose) {
                this.renderStoryEntry({ ...ch, pIndex: 0 }, false);
            }
        }

        if (this.scrollEl) {
            this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
        }

        if (this.storyPlaylist.length > 0) {
            this.currentBeatIndex = this.storyPlaylist.length - 1;
            this._updateCardStates();
        }
    }

    renderStoryEntry(entry, shouldScroll = true) {
        if (!this.listEl || !entry) return null;

        if (!this.storyPlaylist) this.storyPlaylist = [];
        const playlistIndex = this.storyPlaylist.length;

        const chNum = entry.chapter_num || (playlistIndex + 1);
        const pIdx = (entry.pIndex !== undefined && entry.pIndex !== null) ? entry.pIndex : 0;
        const beatId = entry.beatId || `chronicle-beat-${chNum}-${pIdx}`;
        const safeBeatId = this.escapeHtml(beatId);

        const isDeath = Boolean(entry.isDeath || entry.type === 'HERO_DEATH' || (entry.title && entry.title.includes('Epitaph')));
        const block = document.createElement('div');
        let cardClass = isDeath ? 'flowing-paragraph-block chapter-card chapter-death' : 'flowing-paragraph-block chapter-card';
        if (entry.isStoryPrompt) cardClass += ' chapter-story-prompt';
        block.className = cardClass;
        block.id = beatId;
        block.setAttribute('data-beat-id', beatId);
        block.setAttribute('data-beat-index', playlistIndex);
        block.setAttribute('data-chapter-num', chNum);
        block.setAttribute('data-p-index', pIdx);

        const depth = (entry.depth !== undefined && entry.depth !== null)
            ? entry.depth
            : (this.currentHero ? this.currentHero.depth : 0);
        const depthLabel = depth === 0 ? 'Town' : `${depth * 50}ft`;
        let headerBadge = isDeath ? `<svg class="menu-svg" aria-hidden="true"><use href="#ico-skull"/></svg> ${depthLabel} • Requiem` : depthLabel;
        if (entry.storyArcBadge) {
            headerBadge = `${this.escapeHtml(entry.storyArcBadge)} • ${headerBadge}`;
        } else if (this.grounder && typeof this.grounder.getStoryArchitecture === 'function') {
            const arch = this.grounder.getStoryArchitecture(this.getActiveRealm(), depth);
            if (arch && arch.currentDivision) {
                headerBadge = `${this.escapeHtml(arch.currentDivision)} • ${headerBadge}`;
            }
        }
        if (this.activeMythicVow && this.activeMythicVow.epithet && !isDeath) {
            headerBadge += ` • Vow: ${this.escapeHtml(this.activeMythicVow.epithet)}`;
        }
        if (entry.isStoryPrompt) {
            headerBadge = `${headerBadge} • Tale`;
        } else if (entry.isCatchUp && entry.actionBreakdown && entry.actionBreakdown.total >= 3 && entry.actionBreakdown.summaryText) {
            headerBadge = `${headerBadge} • (+${this.escapeHtml(entry.actionBreakdown.summaryText)})`;
        }

        let html = `
            <div class="flowing-paragraph-header ${isDeath ? 'death-header' : ''}">
                <span class="entry-meta-depth ${isDeath ? 'death-badge' : ''}">${headerBadge}</span>
                <div class="flowing-paragraph-actions">
                    <button type="button" class="flow-sketch-btn" data-beat-id="${safeBeatId}" data-beat-index="${playlistIndex}" title="Sketch the humor or horror of this scene"><svg class="menu-svg" aria-hidden="true"><use href="#ico-sketch"/></svg></button>
                    <button type="button" class="flow-play-btn" data-beat-id="${safeBeatId}" data-beat-index="${playlistIndex}" title="${isDeath ? 'Hear the Requiem' : 'Play story from here'}">▶</button>
                </div>
            </div>
        `;

        if (entry.isCatchUp && entry.actionBreakdown && entry.actionBreakdown.total >= 3) {
            html += `
                <div class="catchup-context-banner">
                    <span class="catchup-badge"><svg class="menu-svg" aria-hidden="true"><use href="#ico-bolt"/></svg> Action Flurry</span>
                    <span class="catchup-breakdown">${entry.actionBreakdown.total} buffered events synthesized: ${this.escapeHtml(entry.actionBreakdown.summaryText)}</span>
                </div>
            `;
        }

        html += `<p class="chapter-prose ${isDeath ? 'death-prose' : ''}">${this.escapeHtml(entry.prose || '')}</p>`;

        if (entry.dialogue && entry.dialogue.text) {
            if (entry.dialogue.isNoise) {
                html += `
                    <div class="chapter-dialogue creature-sound-box">
                        <span class="dialogue-speaker">${this.escapeHtml(entry.dialogue.speaker || '')}</span>
                        <span class="dialogue-sound-noise">${this.escapeHtml(entry.dialogue.text || '')}</span>
                    </div>
                `;
            } else {
                html += `
                    <div class="chapter-dialogue">
                        <span class="dialogue-speaker">${this.escapeHtml(entry.dialogue.speaker || '')}</span>
                        "${this.escapeHtml(entry.dialogue.text || '')}"
                    </div>
                `;
            }
        }

        if (entry.insight) {
            html += `
                <div class="lorekeeper-insight ${isDeath ? 'death-insight' : ''}">
                    <span class="lorekeeper-insight-icon"><svg class="menu-svg" aria-hidden="true"><use href="#ico-${isDeath ? 'skull' : 'tome'}"/></svg></span>
                    <span><strong>${isDeath ? 'Epitaph:' : 'Lorekeeper:'}</strong> ${this.escapeHtml(entry.insight || '')}</span>
                </div>
            `;
        }

        if (entry.crossroads && Array.isArray(entry.crossroads.choices) && entry.crossroads.choices.length > 0) {
            const choicesHtml = entry.crossroads.choices.map(c => `
                <button type="button" class="chronicle-vow-choice-btn ${this.activeMythicVow && this.activeMythicVow.id === c.id ? 'is-sworn' : ''}" data-vow-id="${this.escapeHtml(c.id)}" title="${this.escapeHtml(c.summary)}">
                    <span class="vow-choice-label">${this.escapeHtml(c.label)}</span>
                    <span class="vow-choice-epithet">${this.escapeHtml(c.epithet)}</span>
                </button>
            `).join('');
            html += `
                <div class="chronicle-crossroads-box">
                    <div class="chronicle-crossroads-header"><svg class="menu-svg" aria-hidden="true"><use href="#ico-lantern"/></svg> ${this.escapeHtml(entry.crossroads.heading || 'Mythic Crossroads')}</div>
                    <div class="chronicle-crossroads-prompt">${this.escapeHtml(entry.crossroads.prompt || '')}</div>
                    <div class="chronicle-vow-choices">${choicesHtml}</div>
                </div>
            `;
        }

        block.innerHTML = html;

        const vowBtns = block.querySelectorAll('.chronicle-vow-choice-btn');
        if (vowBtns && vowBtns.length > 0) {
            vowBtns.forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const vowId = btn.getAttribute('data-vow-id');
                    if (vowId) this.swearMythicVow(vowId);
                });
            });
        }

        const sketchBeatBtn = block.querySelector('.flow-sketch-btn');
        if (sketchBeatBtn) {
            sketchBeatBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.promptHeroActionSketch(entry, { event: entry.event || this.lastTriggeredEvent, autoTriggered: false });
            });
        }

        // Play from here & selection click handlers
        const playBtn = block.querySelector('.flow-play-btn');
        if (playBtn) {
            playBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock();
                const idxAttr = playBtn.getAttribute('data-beat-index');
                const targetIdx = (idxAttr !== null && idxAttr !== undefined) ? parseInt(idxAttr, 10) : playlistIndex;
                this.toggleBeatPlayback(targetIdx);
            });
        }
        block.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const idxAttr = block.getAttribute('data-beat-index');
            const targetIdx = (idxAttr !== null && idxAttr !== undefined) ? parseInt(idxAttr, 10) : playlistIndex;
            this.selectBeat(targetIdx);
        });
        block.addEventListener('dblclick', (e) => {
            if (e.target.closest('button')) return;
            if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock();
            const idxAttr = block.getAttribute('data-beat-index');
            const targetIdx = (idxAttr !== null && idxAttr !== undefined) ? parseInt(idxAttr, 10) : playlistIndex;
            this.playStoryFrom(targetIdx);
        });

        this.listEl.appendChild(block);

        // O(1) Incremental Playlist Synchronization (bypasses full O(N) chronicle traversal)
        this.storyPlaylist.push({
            elementId: beatId,
            chapterNum: chNum,
            pIndex: pIdx,
            text: entry.prose || '',
            dialogue: entry.dialogue || null,
            role: entry.isLorekeeper ? 'mentor' : 'narrator'
        });

        if (this.storyPlaylist.length > 0 && typeof this.prewarmBeat === 'function') {
            const nextIdx = (this.currentBeatIndex || 0) + 1;
            if (nextIdx < this.storyPlaylist.length) {
                this.prewarmBeat(this.storyPlaylist[nextIdx]);
            }
        }

        if (shouldScroll && this.scrollEl) {
            const distFromBottom = (this.scrollEl.scrollHeight || 0) - (this.scrollEl.scrollTop || 0) - (this.scrollEl.clientHeight || 0);
            if (distFromBottom <= 120 || !this.scrollEl.scrollHeight) {
                this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
            }
        }

        return block;
    }

    renderChapterCard(ch, shouldScroll = true) {
        return this.renderStoryEntry(ch, shouldScroll);
    }

    renderFlowingParagraph(entry, shouldScroll = true) {
        return this.renderStoryEntry(entry, shouldScroll);
    }

    buildStoryPlaylist() {
        this.storyPlaylist = [];
        if (!this.activeChronicle || !this.activeChronicle.chapters) return;

        this.activeChronicle.chapters.forEach((ch, chIdx) => {
            const chNum = ch.chapter_num || (chIdx + 1);
            if (ch.paragraphs && ch.paragraphs.length > 0) {
                ch.paragraphs.forEach((p, pIdx) => {
                    const beatId = `chronicle-beat-${chNum}-${pIdx}`;
                    this.storyPlaylist.push({
                        elementId: beatId,
                        chapterNum: chNum,
                        pIndex: pIdx,
                        text: p.prose || '',
                        dialogue: p.dialogue || null,
                        role: p.isLorekeeper ? 'mentor' : 'narrator'
                    });
                });
            } else if (ch.prose) {
                const beatId = `chronicle-beat-${chNum}-0`;
                this.storyPlaylist.push({
                    elementId: beatId,
                    chapterNum: chNum,
                    pIndex: 0,
                    text: ch.prose || '',
                    dialogue: ch.dialogue || null,
                    role: ch.isLorekeeper ? 'mentor' : 'narrator'
                });
            }
        });

        // Synchronize DOM card indices strictly with playlist-backed story beats
        this._syncPlaylistDomIndices();
    }

    _syncPlaylistDomIndices() {
        if (!this.listEl || typeof this.listEl.querySelectorAll !== 'function') return;
        const nonPlaylist = this.listEl.querySelectorAll('.is-coalesced-into-epoch, .creature-chat-card, .object-appraisal-card, [data-non-playlist="true"]');
        nonPlaylist.forEach((el) => {
            if (typeof el.removeAttribute === 'function') {
                el.removeAttribute('data-beat-index');
            }
        });
        const cards = this.listEl.querySelectorAll('.flowing-paragraph-block:not(.is-coalesced-into-epoch)');
        cards.forEach((card, idx) => {
            card.setAttribute('data-beat-index', idx);
            const btn = card.querySelector('.flow-play-btn');
            if (btn) {
                btn.setAttribute('data-beat-index', idx);
            }
            const sBtn = card.querySelector('.flow-sketch-btn');
            if (sBtn) {
                sBtn.setAttribute('data-beat-index', idx);
            }
        });
    }

    toggleBeatPlayback(targetIdx) {
        if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock();
        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.storyPlaylist.length === 0) return;

        targetIdx = Math.max(0, Math.min(targetIdx, this.storyPlaylist.length - 1));

        // If story playback is currently active on this card: pause it
        if (this.isStoryPlaying && this.currentBeatIndex === targetIdx && !this.audio?.isPaused) {
            this.pauseStoryPlayback();
            return;
        }

        // If story playback was paused on this card: resume it
        if (this.audio && this.audio.isPaused && this.pausedBeatIndex === targetIdx) {
            this.resumeStoryPlayback();
            return;
        }

        // Switching to a different beat: start playing immediately from this chosen beat
        this.playStoryFrom(targetIdx);
    }

    selectBeat(targetIdx) {
        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.storyPlaylist.length === 0) return;

        targetIdx = Math.max(0, Math.min(targetIdx, this.storyPlaylist.length - 1));

        // If audio was paused on a different beat, discard old paused buffer
        if (this.audio && this.audio.isPaused && this.pausedBeatIndex !== null && this.pausedBeatIndex !== targetIdx) {
            this.audio.stopSpeaking();
            this.pausedBeatIndex = null;
        }

        this.currentBeatIndex = targetIdx;
        this._updateCardStates();

        if (this.statusTextEl) {
            const isSpeaking = (this.isStoryPlaying || (this.audio && this.audio.isSpeaking)) && !this.audio?.isPaused;
            if (isSpeaking) {
                this.statusTextEl.textContent = `▶ Reading passage ${targetIdx + 1} of ${this.storyPlaylist.length}`;
            } else if (this.audio && this.audio.isPaused && this.pausedBeatIndex === targetIdx) {
                this.statusTextEl.textContent = `⏸ Paused at passage ${targetIdx + 1} of ${this.storyPlaylist.length}`;
            } else {
                this.statusTextEl.textContent = `Passage ${targetIdx + 1} of ${this.storyPlaylist.length} selected — Press Play [Alt+P]`;
            }
        }
        this.updatePlayButtonUI();
    }

    playStoryFromElementId(elementIdOrIndex) {
        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.storyPlaylist.length === 0) return;

        let foundIdx = -1;
        if (typeof elementIdOrIndex === 'number' && !isNaN(elementIdOrIndex)) {
            foundIdx = elementIdOrIndex;
        } else if (elementIdOrIndex) {
            foundIdx = this.storyPlaylist.findIndex(b => b.elementId === elementIdOrIndex);
            if (foundIdx === -1 && typeof elementIdOrIndex === 'string') {
                const match = elementIdOrIndex.match(/chronicle-beat-(\d+)(?:-(\d+))?/);
                if (match) {
                    const targetCh = parseInt(match[1], 10);
                    const targetP = match[2] !== undefined ? parseInt(match[2], 10) : 0;
                    foundIdx = this.storyPlaylist.findIndex(b => b.chapterNum === targetCh && b.pIndex === targetP);
                    if (foundIdx === -1) {
                        foundIdx = this.storyPlaylist.findIndex(b => b.chapterNum === targetCh);
                    }
                }
            }
        }

        if (foundIdx === -1) {
            foundIdx = (typeof this.currentBeatIndex === 'number' && this.currentBeatIndex >= 0)
                ? this.currentBeatIndex
                : 0;
        }

        this.toggleBeatPlayback(foundIdx);
    }

    async playStoryFrom(beatIndex = null) {
        if (!this.audio) return;
        if (typeof this.audio.unlock === 'function') {
            this.audio.unlock();
        }
        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.storyPlaylist.length === 0) return;

        // Auto-unmute for playback since player explicitly invoked Play
        if (this._isAudioMuted() || !this.audio.enabled) {
            this.audio.setMuted(false);
            if (typeof this.audio.voiceVolume === 'number' && this.audio.voiceVolume <= 0) {
                this.audio.setVoiceVolume(1.0);
            }
            this.updateAudioControlsUI();
        }

        // Determine target beat index: default to current position ("play from where we are")
        let targetIdx = this.currentBeatIndex;
        if (typeof beatIndex === 'number' && !isNaN(beatIndex)) {
            targetIdx = beatIndex;
        } else if (targetIdx === null || targetIdx === undefined || targetIdx < 0) {
            targetIdx = 0;
        }
        targetIdx = Math.max(0, Math.min(targetIdx, this.storyPlaylist.length - 1));

        // If currently paused on the exact current beat and beatIndex wasn't changed, seamlessly resume
        if (this.audio.isPaused && this.pausedBeatIndex === targetIdx && (beatIndex === null || beatIndex === undefined || beatIndex === this.currentBeatIndex)) {
            this.resumeStoryPlayback();
            return;
        }

        // Stop prior speech immediately
        this.audio.stopSpeaking();
        this.pausedBeatIndex = null;

        // Increment playbackSessionId to invalidate any prior running or suspended loops
        const sessionId = ++this.playbackSessionId;

        this.currentBeatIndex = targetIdx;
        this.isStoryPlaying = true;
        this._updateCardStates();
        this.updatePlayButtonUI();

        await this._playNextBeat(sessionId);
    }

    /**
     * Lookahead Beat Pre-Warming:
     * Synthesizes and decodes an upcoming beat into an in-memory AudioBuffer ahead of time.
     * Guarantees 0ms delay between chapters and paragraphs during continuous audiobook playback.
     */
    prewarmBeat(beat) {
        if (!beat || !beat.text || !this.audio || typeof this.audio.prewarmUtterance !== 'function') return;
        if (this._isAudioMuted()) return;
        const activeRealm = this.getActiveRealm();
        const langMode = this.getLanguageMode();
        try {
            if (beat.role === 'mentor') {
                const mentorName = this.getLorekeeperName();
                const mentorProfile = this.grounder ? this.grounder.resolveVoiceProfile({ name: mentorName, race: 'Human' }, this.currentHero, 'counsel', this.tradition, false, activeRealm, langMode) : null;
                if (mentorProfile) {
                    mentorProfile.geminiTag = mentorProfile.geminiTag || '[solemnly, with wise gravitas]';
                    mentorProfile.directorNote = mentorProfile.directorNote || 'An ancient scholar and lorekeeper reciting the living chronicle';
                }
                const mOpts = { ...(mentorProfile || {}), engine: this.audio.ttsEngine || 'gemini' };
                this.audio.prewarmUtterance(beat.text, 'mentor', mentorName, null, mOpts).catch(() => {});
            } else {
                const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, this.currentHero, '', this.tradition, false, activeRealm, langMode) : null;
                const speakOpts = { ...(narrProfile || {}), narrator: narrProfile, engine: this.audio.ttsEngine || 'gemini' };
                this.audio.prewarmUtterance(beat.text, 'narrator', '', null, speakOpts).catch(() => {});
                if (beat.text) {
                    const clean = beat.text.replace(/<[^>]*>/g, '').trim();
                    const sentences = clean.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)?.map(s => s.trim()).filter(Boolean) || [clean];
                    if (sentences.length > 2 && clean.length > 240 && sentences[0].length >= 15) {
                        const s1 = sentences[0];
                        const remainder = sentences.slice(1).join(' ');
                        if (s1 && remainder) {
                            this.audio.prewarmUtterance(s1, 'narrator', '', null, speakOpts).catch(() => {});
                            this.audio.prewarmUtterance(remainder, 'narrator', '', null, speakOpts).catch(() => {});
                        }
                    }
                }
                if (beat.dialogue && beat.dialogue.text && !beat.dialogue.isNoise) {
                    const speakerEntity = beat.dialogue.creature || { name: beat.dialogue.speaker };
                    const cProfile = this.grounder ? this.grounder.resolveVoiceProfile(speakerEntity, this.currentHero, '', this.tradition, false, activeRealm, langMode) : null;
                    const dOpts = cProfile ? { ...cProfile, engine: this.audio.ttsEngine || 'gemini' } : { engine: this.audio.ttsEngine || 'gemini' };
                    this.audio.prewarmUtterance(beat.dialogue.text, 'creature', beat.dialogue.speaker, beat.dialogue.recommendedVoice || null, dOpts).catch(() => {});
                }
            }
        } catch (_) {}
    }

    async _playNextBeat(sessionId) {
        if (sessionId !== this.playbackSessionId || !this.isStoryPlaying || !this.audio) return;

        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.currentBeatIndex >= this.storyPlaylist.length) {
            this.stopStoryPlayback();
            if (this.statusTextEl) {
                this.statusTextEl.textContent = '✓ Finished reading chronicle.';
            }
            return;
        }

        const beat = this.storyPlaylist[this.currentBeatIndex];
        if (!beat) {
            this.stopStoryPlayback();
            return;
        }

        // Visual Highlight & Card Button State Sync
        this._updateCardStates();

        const el = document.getElementById(beat.elementId) ||
                   document.querySelector(`[data-beat-index="${this.currentBeatIndex}"]`) ||
                   document.querySelector(`[data-beat-id="${beat.elementId}"]`) ||
                   document.querySelector(`[data-chapter-num="${beat.chapterNum}"][data-p-index="${beat.pIndex}"]`) ||
                   document.querySelector(`[data-chapter-num="${beat.chapterNum}"]`);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        if (this.statusTextEl) {
            this.statusTextEl.textContent = `▶ Reading passage ${this.currentBeatIndex + 1} of ${this.storyPlaylist.length}`;
        }
        this.updatePlayButtonUI();

        // Lookahead Beat Pre-Warming:
        // While the current beat is speaking aloud, immediately synthesize and decode
        // the next beat in the background so it plays with 0ms transition latency!
        if (this.currentBeatIndex + 1 < this.storyPlaylist.length) {
            const nextBeat = this.storyPlaylist[this.currentBeatIndex + 1];
            this.prewarmBeat(nextBeat);
        }

        this.isSpeakingBeat = true;
        const playRealm = this.getActiveRealm();
        const playLang = this.getLanguageMode();
        try {
            if (beat.role === 'mentor') {
                const mentorName = this.getLorekeeperName();
                const mentorProfile = this.grounder ? this.grounder.resolveVoiceProfile({ name: mentorName, race: 'Human' }, this.currentHero, 'counsel', this.tradition, false, playRealm, playLang) : null;
                if (mentorProfile) {
                    mentorProfile.geminiTag = mentorProfile.geminiTag || '[solemnly, with wise gravitas]';
                    mentorProfile.directorNote = mentorProfile.directorNote || 'An ancient scholar and lorekeeper reciting the living chronicle';
                }
                await this.audio.speakUtterance(beat.text, 'mentor', mentorName, null, { ...(mentorProfile || {}), engine: this.audio.ttsEngine || 'gemini' });
            } else {
                const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, this.currentHero, '', this.tradition, false, playRealm, playLang) : null;
                if (beat.dialogue && this.grounder) {
                    const speakerEntity = beat.dialogue.creature || { name: beat.dialogue.speaker };
                    beat.dialogue.voiceProfile = this.grounder.resolveVoiceProfile(speakerEntity, this.currentHero, '', this.tradition, false, playRealm, playLang);
                }
                const speakOpts = {
                    narrator: narrProfile,
                    engine: this.audio.ttsEngine
                };
                const speakRes = await this.audio.speak(beat.text, beat.dialogue, null, null, 0, speakOpts);
                if (speakRes && (speakRes.bufferUnavailable || speakRes.error)) {
                    this.isStoryPlaying = false;
                    this.updatePlayButtonUI();
                    this._updateCardStates();
                    return;
                }
            }
        } catch (err) {
            console.warn('[ChronicleManager] Playback error at beat', this.currentBeatIndex, err);
            this.isStoryPlaying = false;
            this.updatePlayButtonUI();
            this._updateCardStates();
            return;
        } finally {
            this.isSpeakingBeat = false;
        }

        // Check if session changed during speech (user clicked Stop, Rewind, Seek, or Next)
        if (sessionId !== this.playbackSessionId) return;

        if (this.isStoryPlaying && !this.audio.isPaused) {
            this.currentBeatIndex++;
            await this._playNextBeat(sessionId);
        }
    }

    _updateCardStates() {
        if (!this.listEl) return;
        const currentIdx = (typeof this.currentBeatIndex === 'number') ? this.currentBeatIndex : -1;
        const isSpeaking = (this.isStoryPlaying || (this.audio && this.audio.isSpeaking)) && !this.audio?.isPaused;
        const isPaused = Boolean(this.audio && this.audio.isPaused && this.pausedBeatIndex === currentIdx);

        const cards = this.listEl.querySelectorAll('.flowing-paragraph-block:not(.is-coalesced-into-epoch)');
        cards.forEach((card, idx) => {
            const cardIdxAttr = card.getAttribute('data-beat-index');
            const cardIdx = (cardIdxAttr !== null && cardIdxAttr !== undefined) ? parseInt(cardIdxAttr, 10) : idx;
            const isTarget = (cardIdx === currentIdx);
            const playBtn = card.querySelector('.flow-play-btn');

            if (isTarget) {
                if (isSpeaking) {
                    card.classList.add('narrating-active', 'is-playing');
                    card.classList.remove('narrating-selected', 'is-paused');
                    if (playBtn) {
                        playBtn.textContent = '⏸';
                        playBtn.title = 'Pause passage [Alt+P]';
                        playBtn.classList.add('active', 'playing');
                        playBtn.classList.remove('paused');
                    }
                } else if (isPaused) {
                    card.classList.add('narrating-selected', 'is-paused');
                    card.classList.remove('narrating-active', 'is-playing');
                    if (playBtn) {
                        playBtn.textContent = '▶';
                        playBtn.title = 'Resume passage [Alt+P]';
                        playBtn.classList.add('active', 'paused');
                        playBtn.classList.remove('playing');
                    }
                } else {
                    card.classList.add('narrating-selected');
                    card.classList.remove('narrating-active', 'is-playing', 'is-paused');
                    if (playBtn) {
                        playBtn.textContent = '▶';
                        playBtn.title = 'Play passage from here';
                        playBtn.classList.remove('active', 'playing', 'paused');
                    }
                }
            } else {
                card.classList.remove('narrating-active', 'is-playing', 'is-paused', 'narrating-selected');
                if (playBtn) {
                    playBtn.textContent = '▶';
                    playBtn.title = 'Play passage from here';
                    playBtn.classList.remove('active', 'playing', 'paused');
                }
            }
        });
    }

    pauseStoryPlayback() {
        this.isStoryPlaying = false;
        this.pausedBeatIndex = this.currentBeatIndex;
        if (this.audio) {
            this.audio.pause();
        }
        if (this.statusTextEl) {
            const beatNum = (typeof this.currentBeatIndex === 'number' && this.currentBeatIndex >= 0) ? this.currentBeatIndex + 1 : 1;
            const total = (this.storyPlaylist && this.storyPlaylist.length) ? this.storyPlaylist.length : beatNum;
            this.statusTextEl.textContent = `⏸ Paused at passage ${beatNum} of ${total}`;
        }
        this._updateCardStates();
        this.updatePlayButtonUI();
    }

    resumeStoryPlayback() {
        if (this.pausedBeatIndex !== null && this.pausedBeatIndex !== this.currentBeatIndex) {
            if (this.audio) this.audio.stopSpeaking();
            this.pausedBeatIndex = null;
            this.playStoryFrom(this.currentBeatIndex);
            return;
        }

        this.isStoryPlaying = true;
        this.pausedBeatIndex = null;
        if (this.audio) {
            this.audio.resume();
        }
        if (this.statusTextEl) {
            const beatNum = (typeof this.currentBeatIndex === 'number' && this.currentBeatIndex >= 0) ? this.currentBeatIndex + 1 : 1;
            const total = (this.storyPlaylist && this.storyPlaylist.length) ? this.storyPlaylist.length : beatNum;
            this.statusTextEl.textContent = `▶ Reading passage ${beatNum} of ${total}`;
        }
        this._updateCardStates();
        this.updatePlayButtonUI();

        // If no utterance was actively suspended mid-speech, resume loop to next beat
        if (!this.isSpeakingBeat && (!this.audio || !this.audio.isSpeaking)) {
            this._playNextBeat(this.playbackSessionId);
        }
    }

    toggleStoryPlayback() {
        if (this.audio && typeof this.audio.unlock === 'function') {
            this.audio.unlock();
        }
        if (this.isVoiceLoading) {
            console.log('[ChronicleManager] Voice is currently generating/loading, ignoring impatient play click.');
            return;
        }
        const isSpeaking = (this.isStoryPlaying || (this.audio && this.audio.isSpeaking)) && !this.audio?.isPaused;
        if (isSpeaking) {
            this.pauseStoryPlayback();
        } else if (this.audio && this.audio.isPaused && this.pausedBeatIndex === this.currentBeatIndex) {
            this.resumeStoryPlayback();
        } else {
            this.playStoryFrom(this.currentBeatIndex);
        }
    }

    stopStoryPlayback() {
        this.playbackSessionId++; // Invalidate running loops
        this.isStoryPlaying = false;
        this.isSpeakingBeat = false;
        this.pausedBeatIndex = null;
        if (this.audio) {
            this.audio.stopSpeaking();
        }
        this._updateCardStates();
        if (this.statusTextEl) {
            const beatNum = (typeof this.currentBeatIndex === 'number' && this.currentBeatIndex >= 0) ? this.currentBeatIndex + 1 : 1;
            const total = (this.storyPlaylist && this.storyPlaylist.length) ? this.storyPlaylist.length : beatNum;
            this.statusTextEl.textContent = `⏹ Stopped at passage ${beatNum} of ${total}`;
        }
        this.updatePlayButtonUI();
    }

    rewindStoryPlayback() {
        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.storyPlaylist.length === 0) return;

        const isSpeaking = (this.isStoryPlaying || (this.audio && this.audio.isSpeaking)) && !this.audio?.isPaused;
        const currentTime = (this.audio && typeof this.audio.getCurrentTime === 'function')
            ? this.audio.getCurrentTime()
            : 0;

        let targetIdx = this.currentBeatIndex;
        if (isSpeaking && currentTime > 2.0) {
            targetIdx = this.currentBeatIndex;
        } else {
            targetIdx = Math.max(0, this.currentBeatIndex - 1);
        }

        if (isSpeaking) {
            this.playStoryFrom(targetIdx);
        } else {
            this.selectBeat(targetIdx);
            const el = document.querySelector(`[data-beat-index="${targetIdx}"]`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    forwardStoryPlayback() {
        if (!this.storyPlaylist || this.storyPlaylist.length === 0) {
            this.buildStoryPlaylist();
        }
        if (this.storyPlaylist.length === 0) return;

        const isSpeaking = (this.isStoryPlaying || (this.audio && this.audio.isSpeaking)) && !this.audio?.isPaused;
        const targetIdx = Math.min(this.storyPlaylist.length - 1, this.currentBeatIndex + 1);

        if (isSpeaking) {
            this.playStoryFrom(targetIdx);
        } else {
            this.selectBeat(targetIdx);
            const el = document.querySelector(`[data-beat-index="${targetIdx}"]`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    updatePlayButtonUI() {
        const isSpeaking = (this.isStoryPlaying || (this.audio && this.audio.isSpeaking)) && !this.audio?.isPaused;
        const isPaused = Boolean(this.audio && this.audio.isPaused && this.pausedBeatIndex === this.currentBeatIndex);

        if (this.btnPlayStory) {
            if (this.isVoiceLoading) {
                this.btnPlayStory.classList.add('loading');
                this.btnPlayStory.disabled = true;
                this.btnPlayStory.innerHTML = `<span class="voice-loading-spinner"></span> <span class="btn-play-text">Voicing...</span>`;
                return;
            }
            this.btnPlayStory.disabled = false;
            this.btnPlayStory.classList.remove('loading');
            if (isSpeaking) {
                this.btnPlayStory.textContent = '⏸ Pause';
                this.btnPlayStory.title = 'Pause Story Audio [Alt+P]';
                this.btnPlayStory.classList.add('active');
            } else if (isPaused) {
                this.btnPlayStory.textContent = '▶ Resume';
                this.btnPlayStory.title = 'Resume Story Audio [Alt+P]';
                this.btnPlayStory.classList.add('active');
            } else {
                this.btnPlayStory.textContent = '▶ Play';
                this.btnPlayStory.title = 'Play Story from Selected Passage [Alt+P]';
                this.btnPlayStory.classList.remove('active');
            }
        }
        if (this.btnStopStory) {
            if (isSpeaking || isPaused) {
                this.btnStopStory.classList.add('active');
            } else {
                this.btnStopStory.classList.remove('active');
            }
        }
    }

    onVoiceLoadingState(loading, details) {
        this.isVoiceLoading = !!loading;
        if (this.btnPlayStory) {
            this.btnPlayStory.classList.toggle('loading', this.isVoiceLoading);
            if (this.isVoiceLoading) {
                this.btnPlayStory.disabled = true;
                this.btnPlayStory.innerHTML = `<span class="voice-loading-spinner"></span> <span class="btn-play-text">Voicing...</span>`;
                this.btnPlayStory.title = 'Generating voice with Gemini... please wait';
            } else {
                this.btnPlayStory.disabled = false;
                this.updatePlayButtonUI();
            }
        }
        if (this.statusTextEl) {
            if (this.isVoiceLoading) {
                this.statusTextEl.classList.add('voice-loading-pulse');
                this.statusTextEl.innerHTML = `<span class="voice-pulse-dot"></span> ${escapeHtml(details) || 'Voicing chronicle with Gemini...'}`;
            } else {
                this.statusTextEl.classList.remove('voice-loading-pulse');
            }
        }
    }

    getLedgerSummary() {
        if (!this.unvoicedEventLedger || this.unvoicedEventLedger.length === 0) return '';
        let paces = 0, strikes = 0, spells = 0, potions = 0, kills = 0;
        for (const item of this.unvoicedEventLedger) {
            const ev = item.event;
            if (!ev) continue;
            const t = ev.type;
            if (t === 'HERO_MOVE' || t === 'EXPLORATION_FLOW' || t === 'FLOOR_CHANGE' || t === 'STEP') {
                paces++;
            } else if (t === 'COMBAT_EXCHANGE' || t === 'COMBAT_EPISODE' || t === 'MELEE_ATTACK' || t === 'MISSILE_ATTACK') {
                strikes++;
                if (ev.data && Array.isArray(ev.data.kills) && ev.data.kills.length > 0) kills += ev.data.kills.length;
            } else if (t === 'POTION_QUAFFED' || t === 'HEALING_DRAUGHT') {
                potions++;
            } else if (t === 'UNIQUE_SLAIN' || t === 'MONSTER_DIES') {
                kills++;
            } else if (ev.data && ev.data.attackMedium && (ev.data.attackMedium.type === 'spell' || ev.data.attackMedium.method === 'spell')) {
                spells++;
            }
        }
        const parts = [];
        if (paces > 0) parts.push(`${paces} pace${paces > 1 ? 's' : ''}`);
        if (strikes > 0) parts.push(`${strikes} strike${strikes > 1 ? 's' : ''}`);
        if (spells > 0) parts.push(`${spells} spell${spells > 1 ? 's' : ''}`);
        if (potions > 0) parts.push(`${potions} potion${potions > 1 ? 's' : ''}`);
        if (kills > 0) parts.push(`${kills} kill${kills > 1 ? 's' : ''}`);
        return parts.length > 0 ? parts.join(', ') : `${this.unvoicedEventLedger.length} action${this.unvoicedEventLedger.length > 1 ? 's' : ''}`;
    }

    showHudToast(text, duration = 3200) {
        if (!this.hudToastEl) return;
        this.hudToastEl.textContent = text;
        this.hudToastEl.style.display = 'inline-flex';
        this.hudToastEl.classList.remove('fade-out');
        this.hudToastEl.classList.add('visible');

        if (this._toastTimeout) clearTimeout(this._toastTimeout);
        this._toastTimeout = setTimeout(() => {
            if (this.hudToastEl) {
                this.hudToastEl.classList.add('fade-out');
                setTimeout(() => {
                    if (this.hudToastEl && this.hudToastEl.classList.contains('fade-out')) {
                        this.hudToastEl.style.display = 'none';
                        this.hudToastEl.classList.remove('visible', 'fade-out');
                    }
                }, 400);
            }
        }, duration);
    }

    async requestStoryPrompt() {
        const now = Date.now();
        if (this._lastStoryPromptTime && (now - this._lastStoryPromptTime < 3000)) {
            return;
        }
        this._lastStoryPromptTime = now;

        const hero = this.currentHero || (this.lastFrame && this.lastFrame.player);
        if (!hero) {
            this.showHudToast('The Lorekeeper awaits your arrival in the realm...');
            return;
        }

        const tomeBtn = this.btnStoryPromptTome || document.getElementById('btn-chronicle-prompt-tale');
        if (tomeBtn) tomeBtn.classList.add('is-voicing');

        try {
            const realmKey = this.getActiveRealm();
            const langMode = this.getLanguageMode();

            // Extract nearby visible monsters and threat
            const nearbyMonsters = [];
            if (this.lastFrame && Array.isArray(this.lastFrame.monsters)) {
                for (const m of this.lastFrame.monsters) {
                    if (m && m.name) {
                        const dist = (hero.x !== undefined && hero.y !== undefined && m.x !== undefined && m.y !== undefined)
                            ? Math.hypot(m.x - hero.x, m.y - hero.y)
                            : 99;
                        nearbyMonsters.push({ name: m.name, dist });
                    }
                }
                nearbyMonsters.sort((a, b) => a.dist - b.dist);
            } else if (this.dungeon && this.dungeon.monsters) {
                for (const ent of this.dungeon.monsters.values()) {
                    if (ent.monsterData && ent.monsterData.name) {
                        const dist = (hero.x !== undefined && hero.y !== undefined && ent.monsterData.x !== undefined && ent.monsterData.y !== undefined)
                            ? Math.hypot(ent.monsterData.x - hero.x, ent.monsterData.y - hero.y)
                            : 99;
                        nearbyMonsters.push({ name: ent.monsterData.name, dist });
                    }
                }
                nearbyMonsters.sort((a, b) => a.dist - b.dist);
            }

            const dungeonContext = {
                nearbyMonsters: nearbyMonsters,
                lightTurns: (this.lastFrame && this.lastFrame.player && typeof this.lastFrame.player.light === 'number') ? this.lastFrame.player.light : 500,
                potions: 1
            };

            const recentChapters = (this.activeChronicle && Array.isArray(this.activeChronicle.chapters))
                ? this.activeChronicle.chapters.slice(-3)
                : [];
            let beat = null;
            if (this.llm && typeof this.llm.isConfigured === 'function' && this.llm.isConfigured() && typeof this.llm.spinTale === 'function') {
                beat = await this.llm.spinTale(hero, dungeonContext, recentChapters, realmKey, langMode);
            }
            if (!beat && this.grounder && typeof this.grounder.generateStoryPromptBeat === 'function') {
                beat = this.grounder.generateStoryPromptBeat(hero, dungeonContext, realmKey, langMode);
            }
            if (!beat) return;

            if (!this.activeChronicle && this.store) {
                this.startFreshChronicle(hero);
            }

            if (this.store && this.activeChronicle) {
                this.store.appendChapter(this.activeChronicle, beat);
            }
            this.renderStoryEntry(beat, true);

            if (this.statusTextEl) {
                this.statusTextEl.textContent = `${beat.title}`;
            }

            if (this.audio && !this._isAudioMuted()) {
                const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, hero, 'story_prompt', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
                const speakOpts = {
                    narrator: narrProfile,
                    engine: this.audio.ttsEngine,
                    seamless: false
                };
                await this.audio.speak(beat.prose, null, null, null, 0, speakOpts);
                this._highlightActiveCard(beat);
            } else {
                this.showHudToast(`Tale woven in the Living Chronicle. [Alt+C] to read.`);
            }
        } catch (err) {
            console.error('[ChronicleManager] Failed to request story prompt:', err);
        } finally {
            setTimeout(() => {
                if (tomeBtn) tomeBtn.classList.remove('is-voicing');
            }, 1200);
        }
    }

    async swearMythicVow(vowId) {
        if (!vowId || !this.grounder || typeof this.grounder.resolveVowConsequenceBeat !== 'function') return null;
        const hero = this.currentHero || (this.lastFrame && this.lastFrame.player) || { name: 'Adventurer', depth: 0 };
        const realmKey = this.getActiveRealm();
        const langMode = this.getLanguageMode();
        const beat = this.grounder.resolveVowConsequenceBeat(vowId, hero, realmKey, langMode);
        if (!beat) return null;

        this.activeMythicVow = {
            id: beat.vowId || vowId,
            epithet: beat.epithet || '',
            title: beat.title || ''
        };

        if (this.listEl) {
            const buttons = this.listEl.querySelectorAll('.chronicle-vow-choice-btn');
            buttons.forEach(btn => {
                btn.classList.toggle('is-sworn', btn.getAttribute('data-vow-id') === vowId);
            });
        }

        if (!this.activeChronicle && this.store) {
            this.startFreshChronicle(hero);
        }
        if (this.store && this.activeChronicle) {
            this.store.appendChapter(this.activeChronicle, beat);
        }
        this.renderStoryEntry(beat, true);
        this.showHudToast(`Sworn: ${beat.title || vowId}`);

        if (this.audio && !this._isAudioMuted()) {
            const narrProfile = this.grounder.resolveVoiceProfile(null, hero, 'vow', this.tradition, false, realmKey, langMode);
            await this.audio.speak(beat.prose, null, null, null, 0, {
                narrator: narrProfile,
                engine: this.audio.ttsEngine,
                seamless: false
            });
            this._highlightActiveCard(beat);
        }
        return beat;
    }

    async triggerCreatureParley(monster, stance = 'parley') {
        if (!monster || !this.grounder || typeof this.grounder.resolveParleyOutcome !== 'function') return null;
        this.dismissEntityPopover();
        this.showWindow();
        const hero = this.currentHero || (this.lastFrame && this.lastFrame.player) || { name: 'Adventurer', depth: 0 };
        const realmKey = this.getActiveRealm();
        const langMode = this.getLanguageMode();
        const outcome = this.grounder.resolveParleyOutcome(monster, stance, hero, realmKey, langMode, this.lastSeenMessages);
        if (!outcome) return null;

        if (!this.activeChronicle && this.store) {
            this.startFreshChronicle(hero);
        }
        if (this.store && this.activeChronicle) {
            this.store.appendChapter(this.activeChronicle, outcome);
        }
        this.renderStoryEntry(outcome, true);

        if (this.audio && !this._isAudioMuted()) {
            const narrProfile = this.grounder.resolveVoiceProfile(null, hero, 'parley', this.tradition, false, realmKey, langMode);
            await this.audio.speak(outcome.prose, outcome.dialogue, null, null, 0, {
                narrator: narrProfile,
                engine: this.audio.ttsEngine,
                seamless: false
            });
            this._highlightActiveCard(outcome);
        }
        return outcome;
    }

    escapeHtml(str) {
        return escapeHtml(str);
    }

    openSketchLightbox(imageUrl, title, caption, gearBadges = [], statBadges = [], statusBadges = [], historyTimeline = [], statusText = '', options = {}) {
        const getEl = (id) => (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById(id)
            : null;
        if (!this.sketchModal) {
            this.sketchModal = getEl('chronicle-sketch-modal');
            this.sketchModalImg = getEl('chronicle-sketch-modal-img');
            this.sketchModalStatus = getEl('chronicle-sketch-modal-status');
            this.sketchModalCaption = getEl('chronicle-sketch-modal-caption');
            this.sketchModalGear = getEl('chronicle-sketch-modal-gear');
            this.sketchModalTitle = getEl('chronicle-sketch-modal-title');
            this.btnDownloadSketchPng = getEl('btn-download-sketch-png');
            this.btnShareSketchCard = getEl('btn-share-sketch-card');
            this.btnCloseSketchModal = getEl('btn-close-sketch-modal');
        }
        if (!this.sketchModal) return;

        if (!this.sketchModalImg) this.sketchModalImg = getEl('chronicle-sketch-modal-img');
        if (!this.sketchModalStatus) this.sketchModalStatus = getEl('chronicle-sketch-modal-status');
        if (!this.btnShareSketchCard) this.btnShareSketchCard = getEl('btn-share-sketch-card');
        if (!this.btnCloseSketchModal) this.btnCloseSketchModal = getEl('btn-close-sketch-modal');
        if (!this.btnModalRegenSketch) this.btnModalRegenSketch = getEl('btn-modal-regen-sketch');
        this._lastLightboxIsDeath = Boolean(options && options.isDeath);

        if (this.btnModalRegenSketch && !this._modalRegenSketchBound) {
            this._modalRegenSketchBound = true;
            this.btnModalRegenSketch.addEventListener('click', (e) => {
                e.preventDefault();
                if (this._lastLightboxIsDeath && this.lastFrame) {
                    this.renderDeathSketchIntoModal(this.lastFrame, true, { forceRefresh: true });
                } else {
                    this.promptHeroActionSketch(this._lastActiveSketchBeat || null, { forceRefresh: true });
                }
            });
        }

        if (this.btnCloseSketchModal && !this._closeSketchModalLazyBound) {
            this._closeSketchModalLazyBound = true;
            this.btnCloseSketchModal.addEventListener('click', (e) => {
                e.preventDefault();
                if (this._isSketchGenerating) this._sketchModalDismissedByUser = true;
                this.closeSketchLightbox();
            });
        }

        const bgDismissBtn = getEl('btn-sketch-bg-dismiss');
        if (bgDismissBtn && !this._bgDismissSketchBound) {
            this._bgDismissSketchBound = true;
            bgDismissBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this._sketchModalDismissedByUser = true;
                this.closeSketchLightbox();
            });
        }

        if (this.btnShareSketchCard && !this._shareSketchCardBound) {
            this._shareSketchCardBound = true;
            this.btnShareSketchCard.addEventListener('click', (e) => {
                e.preventDefault();
                this.downloadYasdShareCard(
                    this.lastFrame,
                    this._lastActiveSketchCtx || this._lastDeathCtx,
                    (this.sketchModalImg && this.sketchModalImg.getAttribute('src')) || this._lastActiveSketchUrl || this._lastDeathSketchUrl
                );
            });
        }

        const isLoading = Boolean(options && options.isLoading);
        if (this.btnModalRegenSketch && this.btnModalRegenSketch.style) {
            this.btnModalRegenSketch.style.display = isLoading ? 'none' : 'inline-flex';
        }
        const loadingEl = getEl('chronicle-sketch-loading');
        const stageEl = getEl('chronicle-sketch-stage');
        const progressFillEl = getEl('chronicle-sketch-progress-fill');
        const timerEl = getEl('chronicle-sketch-timer');

        if (this.sketchModalTitle && title) {
            this.sketchModalTitle.textContent = title;
        }
        if (this.sketchModalStatus) {
            this.sketchModalStatus.textContent = statusText || (isLoading ? '🎨 Illuminating Scene...' : '✨ Illustrated Scene');
        }

        if (isLoading) {
            if (loadingEl) {
                loadingEl.classList.remove('hidden');
                if (loadingEl.style) loadingEl.style.display = 'flex';
            }
            if (stageEl) {
                stageEl.textContent = options.stageText || 'Illuminating Scene — Composing hero & silhouette...';
            }
            if (progressFillEl && progressFillEl.style) {
                progressFillEl.style.width = '15%';
            }
            if (timerEl) {
                timerEl.textContent = '0.0s elapsed';
            }
            if (this.sketchModalImg) {
                if (this.sketchModalImg.style) this.sketchModalImg.style.display = 'none';
                if (typeof this.sketchModalImg.removeAttribute === 'function') {
                    this.sketchModalImg.removeAttribute('src');
                } else {
                    this.sketchModalImg.src = '';
                }
            }
        } else {
            if (loadingEl) {
                loadingEl.classList.add('hidden');
                if (loadingEl.style) loadingEl.style.display = 'none';
            }
            if (progressFillEl && progressFillEl.style) {
                progressFillEl.style.width = '100%';
            }
            if (this.sketchModalImg) {
                this.sketchModalImg.src = imageUrl || '';
                if (this.sketchModalImg.style) {
                    this.sketchModalImg.style.display = imageUrl ? 'block' : 'none';
                }
            }
        }

        if (this.sketchModalCaption) {
            this.sketchModalCaption.textContent = caption || '';
        }
        if (this.sketchModalGear) {
            this.sketchModalGear.innerHTML = '';
            this.sketchModalGear.style.display = 'none';
        }
        if (this.btnDownloadSketchPng) {
            this.btnDownloadSketchPng.href = (!isLoading && imageUrl) ? imageUrl : '#';
            const cleanName = (title || 'angband3d-hero-sketch').toLowerCase().replace(/[^a-z0-9]+/g, '-');
            this.btnDownloadSketchPng.download = `${cleanName}.png`;
        }
        this.sketchModal.classList.remove('hidden');
        this.sketchModal.style.display = 'flex';
    }

    closeSketchLightbox() {
        if (this._isSketchGenerating) {
            this._sketchModalDismissedByUser = true;
        }
        if (!this.sketchModal) {
            this.sketchModal = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
                ? document.getElementById('chronicle-sketch-modal')
                : null;
        }
        if (!this.sketchModal) return;
        this.sketchModal.classList.add('hidden');
        this.sketchModal.style.display = 'none';
    }

    buildHeroSketchContext(overrideBeat = null, options = {}) {
        const frame = options.frame || this.lastFrame || {};
        const p = frame.player || this.currentHero || {};
        const realm = options.realm || frame.realm || (typeof this.getActiveRealm === 'function' ? this.getActiveRealm() : 'angband') || 'angband';
        const isSilq = (realm === 'silq');
        const mode = options.mode || (p.dead ? (p.winner ? 'victory' : 'death') : 'action');

        const name = p.name || 'Hero';
        const race = p.race || 'Human';
        const heroClass = p.class || p.cls || (isSilq ? 'Edain' : 'Warrior');
        const title = p.title || '';
        const level = p.lev || p.level || 1;
        const depth = frame.depth ?? p.depth ?? 0;
        // # ROOT-CAUSE: C engines do not populate p.died_from in frame JSON, and termRows objects produced [object Object] in status regex
        let rawKilledBy = String(p.died_from || p.killed_by || '').trim();
        const termRows = (frame.term && Array.isArray(frame.term.rows)) ? frame.term.rows : [];
        const termRowStrings = termRows.map(r => typeof r === 'string' ? r : (r && typeof r.g === 'string' ? r.g : ''));
        if (!rawKilledBy && mode === 'death') {
            const fullTermStr = termRowStrings.join('\n');
            const tombMatch = fullTermStr.match(/(?:Slain|Killed|Destroyed)\s+by\s+([^\n\r.]+?)(?:\s+on\s+\d+|\s+at\s+\d+|\.|\s{2,}|$)/i);
            if (tombMatch && tombMatch[1]) {
                rawKilledBy = tombMatch[1].trim();
            } else if (Array.isArray(frame.messages)) {
                for (let mi = frame.messages.length - 1; mi >= 0; mi--) {
                    const mText = String((frame.messages[mi] && frame.messages[mi].text) || frame.messages[mi] || '');
                    const hitMatch = mText.match(/^(?:The|A|An)\s+([a-zA-Z0-9\s,'-]+?)\s+(?:hits|bites|claws|crushes|slaughters|breathes|casts|strikes|gazes|stings|touches|burns|freezes|poisons|shoots|slashes)/i);
                    if (hitMatch && hitMatch[1]) {
                        rawKilledBy = 'a ' + hitMatch[1].trim();
                        break;
                    }
                }
            }
            if (!rawKilledBy) rawKilledBy = 'mortal wounds';
        }
        const killedBy = rawKilledBy
            .replace(/^a\s+([A-Z][a-zA-Z]+)/, '$1')
            .replace(/^a\s+([aeiouAEIOU][a-z]+)/, 'an $1');

        // Vitals
        const hp = p.hp ?? p.chp ?? 10;
        const hp_max = p.hp_max ?? p.mhp ?? 10;
        const mp = p.sp ?? p.csp ?? p.mp ?? p.mana ?? 0;
        const mp_max = p.sp_max ?? p.msp ?? p.mp_max ?? p.max_mana ?? 0;
        const exp = p.exp ?? p.max_exp ?? 0;
        const turn = frame.turn ?? p.turn ?? 1;
        const maxDepth = p.max_depth ?? p.max_dlv ?? frame.max_depth ?? depth;

        let acVal = p.ac ?? p.armor ?? null;
        let goldVal = p.au ?? p.gold ?? 0;
        let speedVal = p.speed ?? null;

        // 1. Scan terminal sidebar & screen rows (rows 0..22) for attributes, AC, Gold, Speed
        const parsedSidebarStats = {};
        for (let r = 0; r < Math.min(termRowStrings.length, 23); r++) {
            const row = termRowStrings[r];
            if (!row) continue;
            // Match attributes / skills: STR, INT, WIS, DEX, CON, CHR, GRA, Mel, Arc, Eva, Stl, Per, Wil, Smt, Sng
            const statRegex = /\b(STR|INT|WIS|DEX|CON|CHR|GRA|Mel|Arc|Eva|Stl|Per|Wil|Smt|Sng)[\s:]+([0-9\/!+]+(?:\s*\([+-]?\d+\))?)/gi;
            let m;
            while ((m = statRegex.exec(row)) !== null) {
                const key = m[1].toUpperCase();
                if (!parsedSidebarStats[key]) {
                    parsedSidebarStats[key] = m[2].trim();
                }
            }
            if (acVal === null) {
                const acMatch = row.match(/\b(?:AC|Armor|[\[\(]\d+,\s*\d+-\d+[\]\)])[\s:]*([+-]?\d+)/i);
                if (acMatch) acVal = parseInt(acMatch[1], 10);
            }
            if (goldVal === 0) {
                const goldMatch = row.match(/\b(?:AU|Gold)[\s:]+([0-9,]+)/i);
                if (goldMatch) goldVal = parseInt(goldMatch[1].replace(/,/g, ''), 10);
            }
            if (speedVal === null) {
                const spdMatch = row.match(/\b(?:Speed|Spd)[\s:]*([+-]?\d+)/i);
                if (spdMatch) speedVal = parseInt(spdMatch[1], 10);
            }
        }
        if (acVal === null) acVal = isSilq ? 2 : 14;
        if (speedVal === null) speedVal = 0;

        // Build stats object (unwrapping { use, cur, val, top, max } objects cleanly)
        const stats = {};
        const statBadges = [];
        const pStats = p.stats || p.stat_cur || p.abilities || null;

        const unwrapStatVal = (v) => {
            if (v === undefined || v === null) return null;
            if (typeof v === 'object') {
                const u = v.use ?? v.cur ?? v.val ?? v.top ?? v.max ?? v.base;
                return (u !== undefined && u !== null && typeof u !== 'object') ? String(u) : null;
            }
            const s = String(v);
            return s.includes('[object') ? null : s;
        };

        const resolveStat = (key, idx, defaultVal) => {
            const upper = key.toUpperCase();
            const lower = key.toLowerCase();
            if (parsedSidebarStats[upper]) return parsedSidebarStats[upper];
            const directVal = unwrapStatVal(p[lower]);
            if (directVal !== null) return directVal;
            if (pStats) {
                if (Array.isArray(pStats) && pStats[idx] !== undefined) {
                    const arrVal = unwrapStatVal(pStats[idx]);
                    if (arrVal !== null) return arrVal;
                }
                if (typeof pStats === 'object') {
                    const upVal = unwrapStatVal(pStats[upper]);
                    if (upVal !== null) return upVal;
                    const loVal = unwrapStatVal(pStats[lower]);
                    if (loVal !== null) return loVal;
                }
            }
            return String(defaultVal);
        };

        if (isSilq) {
            stats.STR = resolveStat('STR', 0, 3);
            stats.DEX = resolveStat('DEX', 1, 3);
            stats.CON = resolveStat('CON', 2, 3);
            stats.GRA = resolveStat('GRA', 3, 3);

            statBadges.push(`STR ${stats.STR}`, `DEX ${stats.DEX}`, `CON ${stats.CON}`, `GRA ${stats.GRA}`);
            statBadges.push(`AC ${acVal}`, `HP ${hp}/${hp_max}`, `AU ${goldVal}`);

            const silqSkills = ['Mel', 'Arc', 'Eva', 'Stl', 'Per', 'Wil', 'Smt', 'Sng'];
            for (const sk of silqSkills) {
                const upper = sk.toUpperCase();
                if (parsedSidebarStats[upper]) {
                    statBadges.push(`${sk} ${parsedSidebarStats[upper]}`);
                }
            }
        } else if (realm === 'dcss') {
            stats.STR = resolveStat('STR', 0, 15);
            stats.INT = resolveStat('INT', 1, 12);
            stats.DEX = resolveStat('DEX', 3, 14);
            statBadges.push(
                `STR ${stats.STR}`,
                `INT ${stats.INT}`,
                `DEX ${stats.DEX}`,
                `AC ${acVal}`,
                `EV ${p.ev ?? 10}`,
                `SH ${p.sh ?? 0}`,
                `HP ${hp}/${hp_max}`,
                `MP ${mp}/${mp_max}`,
                `AU ${goldVal}`
            );
        } else if (realm === 'brogue') {
            stats.STR = resolveStat('STR', 0, 12);
            statBadges.push(
                `STR ${stats.STR}`,
                `AC ${acVal}`,
                `HP ${hp}/${hp_max}`,
                `AU ${goldVal}`,
                `LUMEN ${p.lumenstones || 0}`
            );
        } else {
            stats.STR = resolveStat('STR', 0, 16);
            stats.INT = resolveStat('INT', 1, 12);
            stats.WIS = resolveStat('WIS', 2, 12);
            stats.DEX = resolveStat('DEX', 3, 15);
            stats.CON = resolveStat('CON', 4, 14);
            stats.CHR = resolveStat('CHR', 5, 12);

            statBadges.push(
                `STR ${stats.STR}`,
                `INT ${stats.INT}`,
                `WIS ${stats.WIS}`,
                `DEX ${stats.DEX}`,
                `CON ${stats.CON}`,
                `CHR ${stats.CHR}`,
                `AC ${acVal}`,
                `HP ${hp}/${hp_max}`
            );
            if (mp_max > 0 || mp > 0) {
                statBadges.push(`MP ${mp}/${mp_max}`);
            }
            statBadges.push(`AU ${goldVal}`);
        }

        const vitals = {
            hp,
            hp_max,
            mp,
            mp_max,
            ac: acVal,
            gold: goldVal,
            exp,
            speed: speedVal,
            turn,
            maxDepth
        };

        // Stat Traits
        const parseNum = (val, isSilqScale = false) => {
            if (!val) return 10;
            const s = String(val).trim();
            if (s.includes('/')) return 22; // Angband 18/xx
            const n = parseInt(s, 10);
            if (isNaN(n)) return 10;
            return isSilqScale ? (n * 4) : n;
        };

        const strScore = parseNum(stats.STR, isSilq);
        const dexScore = parseNum(stats.DEX, isSilq);
        const conScore = parseNum(stats.CON, isSilq);
        const intScore = parseNum(stats.INT || 10, isSilq);
        const wisScore = parseNum(stats.WIS || 10, isSilq);
        const graScore = parseNum(stats.GRA || stats.CHR || 10, isSilq);

        const traitParts = [];
        if (strScore >= 16) traitParts.push('mighty muscular frame and formidable melee strength');
        if (dexScore >= 16) traitParts.push('lithe reflexes, agile footing, and quick blade-draw');
        if (conScore >= 16) traitParts.push('broad-shouldered ironclad endurance and high pain threshold');
        if (intScore >= 15) traitParts.push('sharp scholarly gaze and deep arcane insight');
        if (wisScore >= 15) traitParts.push('serene spiritual focus and pious divine aura');
        if (graScore >= 15) traitParts.push('regal bearing, high nobility, and commanding presence');

        if (traitParts.length === 0) {
            traitParts.push('battle-tested adventurer posture and steadfast resolve');
        }
        const statTraits = traitParts.slice(0, 3).join(', ');

        // 2. Active Status Effects & Conditions
        const hpRatio = hp_max > 0 ? (hp / hp_max) : 1;
        const condition = hpRatio < 0.35
            ? 'battle-worn, battered, desperate stance'
            : (hpRatio < 0.7 ? 'weary, soot-stained, alert stance' : 'vigorous, heroic, poised stance');

        // # ROOT-CAUSE: Use termRowStrings so object rows { g, a } do not join as [object Object]
        const bottomText = termRowStrings.slice(-5).join(' ');
        const fullScreenText = termRowStrings.join(' ');
        const testStatus = (re) => re.test(bottomText) || re.test(fullScreenText);

        const isPoisoned = Boolean(p.poisoned || p.status?.poisoned || p.timed?.poisoned || p.effects?.poisoned) || testStatus(/\b(Poisoned|Poison|Psn)\b/i);
        const isCut = Boolean(p.cut || p.status?.cut || p.timed?.cut || p.bleeding) || testStatus(/\b(Cut|Bleeding|Graze|Wound)\b/i);
        const isStunned = Boolean(p.stun || p.stunned || p.status?.stun) || testStatus(/\b(Stun|Stunned)\b/i);
        const isBlind = Boolean(p.blind || p.blindness || p.status?.blind) || testStatus(/\b(Blind)\b/i);
        const isConfused = Boolean(p.confused || p.status?.confused) || testStatus(/\b(Confused|Conf)\b/i);
        const isAfraid = Boolean(p.afraid || p.fear || p.status?.afraid) || testStatus(/\b(Afraid|Fear)\b/i);
        const isBlessed = Boolean(p.blessed || p.status?.blessed || p.timed?.blessed) || testStatus(/\b(Blessed|Bless)\b/i);
        const isHeroic = Boolean(p.hero || p.heroic || p.berserk || p.shero) || testStatus(/\b(Hero|Heroic|Berserk|Shero)\b/i);
        const isFast = Boolean(p.fast || p.haste || (speedVal > 0)) || testStatus(/\b(Fast|Haste|Spd)\b/i);
        const isSlow = Boolean(p.slow || (speedVal < 0)) || testStatus(/\b(Slow)\b/i);
        const isProtEvil = Boolean(p.protevil || p.prtevl) || testStatus(/\b(Protevil|PrtEvl)\b/i);
        const isShielded = Boolean(p.shield || p.shielded || p.shld) || testStatus(/\b(Shield|Shld)\b/i);
        const isStudy = Boolean(p.study) || testStatus(/\b(Study)\b/i);
        const isLowHp = hpRatio < 0.35;
        const hasHighMana = mp_max > 0 && (mp / mp_max) > 0.7;

        const statusBadges = [];
        if (isBlessed) statusBadges.push('✨ Blessed');
        if (isHeroic) statusBadges.push('🔥 Heroic');
        if (isPoisoned) statusBadges.push('☠ Poisoned');
        if (isCut) statusBadges.push('🩸 Bleeding');
        if (isFast) statusBadges.push(speedVal > 0 ? `⚡ Fast (+${speedVal})` : '⚡ Fast');
        if (isSlow) statusBadges.push(speedVal < 0 ? `🐢 Slow (${speedVal})` : '🐢 Slow');
        if (isStunned) statusBadges.push('💫 Stunned');
        if (isBlind) statusBadges.push('👁️‍🗨️ Blind');
        if (isConfused) statusBadges.push('🌀 Confused');
        if (isAfraid) statusBadges.push('😨 Afraid');
        if (isProtEvil) statusBadges.push('🛡 Prot Evil');
        if (isShielded) statusBadges.push('🛡 Shielded');
        if (isStudy) statusBadges.push('📖 Study');

        // Always include overall health/stance badge so statusBadges is never empty
        if (hpRatio >= 0.85) {
            statusBadges.push(`🛡 Vigorous (${Math.round(hpRatio * 100)}% HP)`);
        } else if (hpRatio >= 0.5) {
            statusBadges.push(`⚔ Alert (${Math.round(hpRatio * 100)}% HP)`);
        } else if (hpRatio >= 0.35) {
            statusBadges.push(`⚠️ Weary (${Math.round(hpRatio * 100)}% HP)`);
        } else {
            statusBadges.push(`🩸 Critical (${Math.round(hpRatio * 100)}% HP)`);
        }

        const statusVisuals = {
            isPoisoned,
            isCut,
            isStunned,
            isBlind,
            isBlessed,
            isHeroic,
            isAfraid,
            isFast,
            isLowHp,
            hasHighMana
        };

        // 3. Equipment & Loadout
        const rawItems = [];
        if (Array.isArray(p.equipment)) {
            for (const item of p.equipment) {
                if (item) rawItems.push(item);
            }
        }
        if (rawItems.length === 0 && Array.isArray(p.inventory)) {
            for (const it of p.inventory) {
                if (!it) continue;
                const nm = typeof it === 'string' ? it : String(it.name || it.label || '');
                if (it.equipped || /\((?:weapon in hand|being worn|wielded|alternate weapon|on left|on right|around neck|quivered|in quiver)\)/i.test(nm)) {
                    rawItems.push(it);
                }
            }
        }
        if (p.weapon_item) rawItems.push(p.weapon_item);
        if (p.bow_item) rawItems.push(p.bow_item);
        if (p.shield_item) rawItems.push(p.shield_item);

        const gearBadges = [];
        const seenGear = new Set();
        const effLang = (typeof window !== 'undefined' && (window.__langMode || window.__currentLanguage)) || 'en';

        for (const item of rawItems) {
            let label = '';
            let slot = '';
            if (typeof item === 'string') {
                label = item.replace(/^[a-z]\)\s*/i, '').trim();
            } else if (item && typeof item === 'object') {
                label = String(item.name || item.label || item.desc || '').replace(/^[a-z]\)\s*/i, '').trim();
                slot = String(item.slot ?? item.type ?? '').toLowerCase();
            }
            if (!label || label.toLowerCase().includes('(nothing)') || label.toLowerCase().includes('empty')) continue;

            if (realm === 'hengband' && typeof window !== 'undefined' && window.HengTranslate && typeof window.HengTranslate.translateName === 'function') {
                try {
                    label = window.HengTranslate.translateName(label, 1, effLang) || label;
                } catch (_) {}
            }

            const dedupKey = label.toLowerCase();
            if (seenGear.has(dedupKey)) continue;
            seenGear.add(dedupKey);

            let icon = '🎒';
            const lower = label.toLowerCase();
            if (slot.includes('weapon') || lower.includes('sword') || lower.includes('dagger') || lower.includes('blade') || lower.includes('axe') || lower.includes('mace') || lower.includes('spear') || lower.includes('halberd') || lower.includes('whip') || lower.includes('katana') || lower.includes('naginata')) {
                icon = '⚔';
            } else if (slot.includes('shield') || lower.includes('shield') || lower.includes('buckler')) {
                icon = '🛡';
            } else if (slot.includes('bow') || slot.includes('shoot') || lower.includes('bow') || lower.includes('crossbow') || lower.includes('sling')) {
                icon = '🏹';
            } else if (slot.includes('armour') || slot.includes('armor') || slot.includes('body') || lower.includes('mail') || lower.includes('armour') || lower.includes('armor') || lower.includes('robe') || lower.includes('leather')) {
                icon = '🥋';
            } else if (slot.includes('head') || slot.includes('helm') || lower.includes('helm') || lower.includes('crown') || lower.includes('cap') || lower.includes('hat')) {
                icon = '🪖';
            } else if (slot.includes('cloak') || lower.includes('cloak')) {
                icon = '🧥';
            } else if (slot.includes('boot') || slot.includes('feet') || lower.includes('boot') || lower.includes('shoe')) {
                icon = '👢';
            } else if (slot.includes('glove') || slot.includes('hand') || lower.includes('glove') || lower.includes('gauntlet')) {
                icon = '🧤';
            } else if (slot.includes('light') || lower.includes('torch') || lower.includes('lantern') || lower.includes('phial') || lower.includes('star')) {
                icon = '🔦';
            } else if (slot.includes('ring') || lower.includes('ring')) {
                icon = '💍';
            } else if (slot.includes('amulet') || slot.includes('neck') || lower.includes('amulet') || lower.includes('necklace')) {
                icon = '📿';
            }

            gearBadges.push(`${icon} ${label}`);
        }

        // Notable Carried Inventory Highlights
        const inventoryHighlights = [];
        const rawInv = Array.isArray(p.inventory) ? p.inventory : (Array.isArray(frame.inventory) ? frame.inventory : []);
        const seenInv = new Set();
        for (const it of rawInv) {
            if (!it) continue;
            let label = '';
            if (typeof it === 'string') {
                label = it.replace(/^[a-z]\)\s*/i, '').trim();
            } else if (typeof it === 'object') {
                label = String(it.name || it.label || it.desc || '').replace(/^[a-z]\)\s*/i, '').trim();
            }
            if (!label || label.toLowerCase().includes('(nothing)') || label.toLowerCase().includes('empty')) continue;

            if (realm === 'hengband' && typeof window !== 'undefined' && window.HengTranslate && typeof window.HengTranslate.translateName === 'function') {
                try {
                    label = window.HengTranslate.translateName(label, 1, effLang) || label;
                } catch (_) {}
            }

            const dedup = label.toLowerCase();
            if (seenInv.has(dedup)) continue;
            seenInv.add(dedup);

            let icon = '🎒';
            const lower = label.toLowerCase();
            if (lower.includes('potion')) icon = '🧪';
            else if (lower.includes('scroll')) icon = '📜';
            else if (lower.includes('rod') || lower.includes('wand') || lower.includes('staff')) icon = '🪄';
            else if (lower.includes('book') || lower.includes('grimoire') || lower.includes('magic') || lower.includes('incantation')) icon = '📕';
            else if (lower.includes('ration') || lower.includes('food') || lower.includes('mushroom') || lower.includes('bread') || lower.includes('mango')) icon = '🍞';
            else if (lower.includes('ring')) icon = '💍';
            else if (lower.includes('amulet') || lower.includes('orb of zot') || lower.includes('lumenstone')) icon = '📿';
            else if (lower.includes('sword') || lower.includes('dagger') || lower.includes('blade') || lower.includes('axe') || lower.includes('mace')) icon = '⚔';
            else if (lower.includes('shield')) icon = '🛡';

            inventoryHighlights.push(`${icon} ${label}`);
            if (inventoryHighlights.length >= 5) break;
        }

        // # ROOT-CAUSE: buildHeroSketchContext lacked MasterBestiary visual descriptions, detectCreatureAttitude pet routing,formatRealmDepth labels, and class visual attire, while renderMasterworkCanvasSketch omitted companion heraldry.
        // 4. Visible Monsters (distinguishing loyal pets/allies from hostiles via detectCreatureAttitude & MasterBestiary) and Items
        const visibleMonsters = [];
        const visibleAllies = [];
        const seenMonNames = new Set();
        const pushMonsterCandidate = (rawM, fallbackState = 'hostile') => {
            if (!rawM) return;
            let mName = typeof rawM === 'string' ? rawM : (rawM.name || rawM.monsterName || 'Unknown beast');
            if (realm === 'hengband' && typeof window !== 'undefined' && window.HengTranslate && typeof window.HengTranslate.translateName === 'function') {
                try {
                    mName = window.HengTranslate.translateName(mName, 1, effLang) || mName;
                } catch (_) {}
            }
            const att = (this.grounder && typeof this.grounder.detectCreatureAttitude === 'function')
                ? this.grounder.detectCreatureAttitude(typeof rawM === 'object' ? rawM : { name: mName }, realm)
                : { cleanName: String(mName).replace(/\s*\((?:tame|peaceful|ally|friendly|pet|chained|captive|sleeping|asleep)\)\s*/gi, '').trim(), isTame: /\b(ally|pet|tame)\b/i.test(mName), isPeaceful: /\b(peaceful)\b/i.test(mName) };
            const cleanMName = String(att.cleanName || mName).replace(/^(?:a|an|the)\s+/i, '').trim();
            if (!cleanMName) return;
            const key = cleanMName.toLowerCase();
            if (seenMonNames.has(key)) return;
            seenMonNames.add(key);

            // # ROOT-CAUSE: Use MasterBestiary.describeVisualAnatomy(m, glyph, realm) so visibleAllies and visibleMonsters carry exact 3D model anatomy descriptions.
            const glyph = (typeof rawM === 'object' && (rawM.glyph || rawM.char)) || 'm';
            const mbApi = (typeof window !== 'undefined' && (window.MasterBestiary || window.MASTER_BESTIARY)) || null;
            const mbEntry = (mbApi && typeof mbApi.resolve === 'function')
                ? mbApi.resolve({ name: cleanMName, glyph }, glyph, realm)
                : null;
            const visualDesc = (mbApi && typeof mbApi.describeVisualAnatomy === 'function')
                ? mbApi.describeVisualAnatomy({ name: cleanMName, glyph }, glyph, realm)
                : ((mbEntry && mbEntry.visualDesc) ? mbEntry.visualDesc : '');
            const taxonomy = (mbEntry && mbEntry.taxonomy) ? mbEntry.taxonomy : '';
            const isAlly = Boolean(att.isTame || (typeof rawM === 'object' && (rawM.isPet || rawM.pet || rawM.friendly || rawM.tame)) || /\b(ally|pet|tame)\b/i.test(mName));
            const isPeaceful = Boolean(!isAlly && (att.isPeaceful || att.isShopkeeper || att.isOracle || att.isPriest || att.isGuard));
            const state = isAlly
                ? 'loyal companion'
                : (isPeaceful
                    ? 'peaceful NPC'
                    : ((typeof rawM === 'object' && (rawM.sleep || rawM.asleep || rawM.is_asleep)) ? 'asleep' : ((typeof rawM === 'object' && (rawM.afraid || rawM.is_fleeing)) ? 'fleeing in terror' : fallbackState)));
            if (isAlly) {
                visibleAllies.push({ name: cleanMName, glyph, state, visualDesc, taxonomy });
            } else if (visibleMonsters.length < 4) {
                visibleMonsters.push({ name: cleanMName, glyph, state, visualDesc, taxonomy, isPeaceful });
            }
        };

        if (Array.isArray(frame.monsters)) {
            for (const m of frame.monsters.slice(0, 6)) {
                pushMonsterCandidate(m, 'hostile');
            }
        }
        // Recover targeted/inspected or recently active monsters (assailants, bizarre actors, fleeing foes, or event monster)
        if (this.targetedCreature) pushMonsterCandidate(this.targetedCreature, 'engaged');
        if (this.inspectedEntity && !this.inspectedEntity.tval) pushMonsterCandidate(this.inspectedEntity, 'prowling');
        const activeEv = options.event || overrideBeat?.event || this.lastTriggeredEvent || null;
        if (activeEv && activeEv.data) {
            if (activeEv.data.monster) pushMonsterCandidate(activeEv.data.monster, 'menacing');
            if (activeEv.data.monsterName) pushMonsterCandidate({ name: activeEv.data.monsterName, glyph: activeEv.data.glyph || 'm' }, activeEv.type === 'CREATURE_FLEEING' ? 'fleeing in panic' : 'engaged');
            if (activeEv.data.name && activeEv.type === 'UNIQUE_SLAIN') pushMonsterCandidate({ name: activeEv.data.name, glyph: 'U' }, 'vanquished boss');
        }
        if (this.filter && visibleMonsters.length === 0) {
            if (this.filter.recentBizarreActions && this.filter.recentBizarreActions.size > 0) {
                const lastBz = Array.from(this.filter.recentBizarreActions.keys()).pop();
                if (lastBz) pushMonsterCandidate(lastBz, 'acting bizarrely');
            }
            if (this.filter.recentAssailants && this.filter.recentAssailants.size > 0) {
                const lastAsl = Array.from(this.filter.recentAssailants.keys()).pop();
                if (lastAsl) pushMonsterCandidate(lastAsl, 'attacking');
            }
            if (this.filter.recentFleeings && this.filter.recentFleeings.size > 0) {
                const lastFl = Array.from(this.filter.recentFleeings.keys()).pop();
                if (lastFl) pushMonsterCandidate(lastFl, 'fleeing in terror');
            }
        }
        if (mode === 'death' && killedBy && visibleMonsters.length === 0) {
            const cleanKiller = killedBy.replace(/^(?:a|an|the)\s+/i, '').trim();
            if (cleanKiller && !/starv|hunger|quit|lava|trap|poison|wounds/i.test(cleanKiller)) {
                pushMonsterCandidate({ name: cleanKiller, glyph: 'M' }, 'victorious slayer');
            }
        }

        const visibleItems = [];
        if (Array.isArray(frame.items)) {
            for (const it of frame.items.slice(0, 3)) {
                if (!it) continue;
                let itName = it.name || it.label || 'Item';
                if (realm === 'hengband' && typeof window !== 'undefined' && window.HengTranslate && typeof window.HengTranslate.translateName === 'function') {
                    try {
                        itName = window.HengTranslate.translateName(itName, 1, effLang) || itName;
                    } catch (_) {}
                }
                visibleItems.push(itName);
            }
        }

        let locationLabel = '';
        if (realm === 'dcss') {
            locationLabel = p.place_label || `${p.branch_name || 'Dungeon'}:${depth || 1}`;
        } else if (realm === 'nethack') {
            locationLabel = `${p.branch_name || 'Dungeons of Doom'} (Dlvl ${depth || 1})`;
        } else if (realm === 'brogue') {
            locationLabel = `Depth ${depth || 1} of the Dungeons of Doom`;
        } else if (realm === 'rogue') {
            locationLabel = `Level ${depth || 1} of the Dungeons of Doom`;
        } else if (realm === 'ryod') {
            const bp = (typeof window !== 'undefined' && window.__activeRyodBlueprint) || {};
            locationLabel = depth === 0 ? `${bp.title || 'Rolled Realm'} Sanctuary` : `${bp.title || 'Rolled Realm'} (Floor ${depth})`;
        } else if (depth === 0) {
            if (realm === 'silq') locationLabel = 'Gates of Angband';
            else if (realm === 'frogcomposband') locationLabel = 'Outpost Wilderness';
            else if (realm === 'hengband') locationLabel = 'Town of Morivant';
            else locationLabel = 'Town of Angband';
        } else if (realm === 'silq') {
            locationLabel = `-${depth * 50}ft (Level ${depth} of Angband)`;
        } else if (realm === 'angband' || realm === 'frogcomposband' || realm === 'hengband') {
            locationLabel = `${depth * 50}ft (Level ${depth})`;
        } else {
            locationLabel = `Dungeon Level ${depth}`;
        }

        // 5. Story & Chronicle History (Merge frame.messages + lastSeenMessages + filter buffer so idle frames never lose context!)
        let originSummary = '';
        if (Array.isArray(this.entries) && this.entries.length > 0) {
            originSummary = this.entries[0]?.text || this.entries[0]?.prose || '';
        }
        if (!originSummary && this.activeChronicle && Array.isArray(this.activeChronicle.chapters) && this.activeChronicle.chapters.length > 0) {
            originSummary = this.activeChronicle.chapters[0]?.summary || this.activeChronicle.chapters[0]?.text || '';
        }
        if (!originSummary) {
            originSummary = `A bold ${race} ${heroClass} seeking renown in ${locationLabel}.`;
        }

        const rawMsgPool = [
            ...(Array.isArray(this.filter?.lastSeenMessages) ? this.filter.lastSeenMessages.slice(-10) : []),
            ...(Array.isArray(this.lastSeenMessages) ? this.lastSeenMessages.slice(-10) : []),
            ...(Array.isArray(frame.messages) ? frame.messages.slice(-10) : [])
        ];
        if (activeEv && activeEv.data && typeof activeEv.data.message === 'string') {
            rawMsgPool.push(activeEv.data.message);
        }
        const notableDeeds = [];
        const seenDeedSet = new Set();
        for (const msgObj of rawMsgPool.slice(-14)) {
            const msg = typeof msgObj === 'string' ? msgObj : (msgObj && msgObj.text ? msgObj.text : '');
            if (!msg || typeof msg !== 'string') continue;
            const clean = msg.trim();
            if (clean.length < 5) continue;
            const lKey = clean.toLowerCase();
            if (seenDeedSet.has(lKey)) continue;
            if (/kill|slain|destroy|hit|slash|crush|cast|breathe|found|artifact|level|stair|door|quaff|drink|read|pray|altar|fountain|sink|liberated|rune|amulet|vomit|drool|giggle|babble|beg|insult|mock|jeer|steal|stolen|purse|flee|panic|scream|shriek|trap|paralyz|blind|confus|terrifi|omens|wag|yip|purr|woof/i.test(clean)) {
                seenDeedSet.add(lKey);
                notableDeeds.push(clean);
            }
        }
        if (notableDeeds.length === 0) {
            notableDeeds.push(depth > 0 ? `Delving through ${locationLabel}` : `Preparing for the delve in ${locationLabel}`);
        }

        const historyTimeline = [];
        if (Array.isArray(this.entries) && this.entries.length > 0) {
            historyTimeline.push(this.entries[0].text?.slice(0, 70) || 'Journey commenced');
            if (this.entries.length > 2) {
                const midIdx = Math.floor(this.entries.length / 2);
                historyTimeline.push(this.entries[midIdx].text?.slice(0, 70) || 'Perilous subterranean trial');
            }
            if (this.entries.length > 1) {
                historyTimeline.push(this.entries[this.entries.length - 1].text?.slice(0, 70) || 'Recent struggle in the dark');
            }
        } else if (this.activeChronicle && Array.isArray(this.activeChronicle.chapters) && this.activeChronicle.chapters.length > 0) {
            for (const ch of this.activeChronicle.chapters.slice(-3)) {
                const txt = ch.summary || ch.text || ch.prose || '';
                if (txt) historyTimeline.push(txt.slice(0, 70));
            }
        } else {
            historyTimeline.push(`Embarkation in ${locationLabel}`);
            if (depth > 0) historyTimeline.push(`Deep descent to ${locationLabel}`);
            historyTimeline.push(mode === 'death' ? `Fell to ${killedBy || 'mortal wounds'}` : `Standing vigilant against the darkness`);
        }

        const maxDepthLabel = maxDepth > 0
            ? (this.grounder && typeof this.grounder.formatRealmDepth === 'function' ? this.grounder.formatRealmDepth(maxDepth, realm, p) : `DLvl ${maxDepth}`)
            : 'Surface';
        const storyArc = mode === 'death'
            ? `YASD Demise: Killed by ${killedBy || 'mortal wounds'} at ${locationLabel} • Deepest: ${maxDepthLabel}`
            : `Origin: ${originSummary.slice(0, 75)} • Deepest: ${maxDepthLabel} • Deeds: ${notableDeeds.slice(-2).join('; ').slice(0, 75)}`;

        let narrativeText = overrideBeat?.text || overrideBeat?.prose || '';
        if (mode === 'death' && !overrideBeat) {
            narrativeText = `Here lies ${name} the ${race} ${heroClass} (Level ${level}), overwhelmed by ${killedBy || 'the perils of the depths'} in ${locationLabel}.`;
        } else if (mode === 'victory' && !overrideBeat) {
            narrativeText = `Triumphant ascension! ${name} the ${race} ${heroClass} emerges victorious from ${locationLabel}!`;
        }
        if (!narrativeText && this.activeChronicle && Array.isArray(this.activeChronicle.chapters) && this.activeChronicle.chapters.length > 0) {
            const lastCh = this.activeChronicle.chapters[this.activeChronicle.chapters.length - 1];
            narrativeText = lastCh.text || lastCh.prose || lastCh.summary || '';
        }
        if (!narrativeText && Array.isArray(this.entries) && this.entries.length > 0) {
            narrativeText = this.entries[this.entries.length - 1]?.text || '';
        }
        if (!narrativeText) {
            narrativeText = notableDeeds[notableDeeds.length - 1] || 'Exploring the perilous depths.';
        }

        let realmAtmosphere = '';
        if (realm === 'silq') {
            realmAtmosphere = 'Tolkien First Age Beleriand, Fortress of Angband, black iron architecture, underground smithies, subterranean forge embers, solemn tragic heroic mood.';
        } else if (realm === 'frogcomposband') {
            realmAtmosphere = 'Amber Multiverse and Chaos wildlands, warped stone ruins, swirling chaotic mist, eldritch shadows, surreal dungeon corridors.';
        } else if (realm === 'hengband') {
            realmAtmosphere = 'Feudal Japanese Eastern dark fantasy, mist-veiled pagoda silhouettes, stone lanterns, samurai armor styling, youkai and demon shadows.';
        } else if (realm === 'nethack') {
            realmAtmosphere = 'NetHack Mazes of Menace, eccentric subterranean temple and dungeon vault, glowing high altars, bubbling magic fountains, classic pulp dark-fantasy book illustration.';
        } else if (realm === 'dcss') {
            realmAtmosphere = 'Dungeon Crawl Stone Soup (DCSS), Zot multi-branch subterranean rune vaults, glowing ecumenical altars, ancient carved pillars, intense tactical fantasy combat.';
        } else if (realm === 'brogue') {
            realmAtmosphere = 'Brogue CE subterranean cavern, bioluminescent fungal glow, bubbling crimson lava fissures and deep subterranean lakes, iron captive cages, painterly chiaroscuro.';
        } else if (realm === 'rogue') {
            realmAtmosphere = '1980 Classic Rogue Dungeons of Doom, torchlit rectangular flagstone chambers and winding maze passages, vintage 1980s classic tabletop fantasy cover art style.';
        } else if (realm === 'ryod') {
            const bp = (typeof window !== 'undefined' && window.__activeRyodBlueprint) || {};
            realmAtmosphere = `Custom Rolled Tabletop Fantasy Realm "${bp.title || 'The Rolled Dungeon'}", atmospheric stone vaults, glowing shrines, and dramatic dark-fantasy chiaroscuro.`;
        } else {
            realmAtmosphere = 'Tolkien Middle-earth Angband, deep stone dungeon vault, rough-hewn granite arches, flickering torchlight halo, ancient gothic masonry.';
        }

        const clsLower = String(heroClass || '').toLowerCase();
        let classVisualAttire = '';
        if (clsLower.includes('archeolog')) {
            classVisualAttire = 'wearing a weathered leather expedition fedora hat and rugged explorer jacket, carrying a coiled bullwhip, pick-axe, and glowing brass lantern';
        } else if (clsLower.includes('tourist')) {
            classVisualAttire = 'wearing an eccentric patterned traveler shirt, carrying a leather satchel and flashing magical camera box';
        } else if (clsLower.includes('valkyrie')) {
            classVisualAttire = 'wearing Nordic Valkyrie scale mail and a winged steel helm, wielding a gleaming spear and shield';
        } else if (clsLower.includes('samurai') || clsLower.includes('剑') || clsLower.includes('武')) {
            classVisualAttire = 'clad in traditional lacquered lamellar samurai yoroi armor with a curved katana and wakizashi at the sash';
        } else if (clsLower.includes('monk')) {
            classVisualAttire = 'clad in martial ascetic robes with wrapped hand-bindings and disciplined martial stance';
        } else if (clsLower.includes('caveman') || clsLower.includes('cavewoman') || clsLower.includes('berserker')) {
            classVisualAttire = 'clad in rugged fur pelts and leather straps, wielding a heavy club and primal might';
        }

        const alliesDesc = visibleAllies.length > 0
            ? `Accompanied side-by-side by faithful companion pet/ally: ${visibleAllies.map(a => `${a.name}${a.visualDesc ? ` (depicted accurately as: ${a.visualDesc} — friendly loyal companion, NOT a monster or dragon)` : ' (friendly loyal companion)'}`).join(', ')}.`
            : '';
        const monstersDesc = visibleMonsters.length > 0
            ? `Facing nearby dungeon entities: ${visibleMonsters.map(m => `${m.name} (${m.state}${m.visualDesc ? `, anatomy: ${m.visualDesc}` : ''})`).join(', ')}.`
            : (visibleAllies.length > 0
                ? 'Sharing a quiet, atmospheric moment with their loyal companion in the flickering lantern light amidst ancient dungeon stonework.'
                : 'Surrounded by claustrophobic dungeon shadows, skeletal remains of past delvers, and flickering torchlight.');

        // =====================================================================
        // Humor & Horror Scene Director (Matches Death Sketch Intensity!)
        // Every Tome Sketch highlights the Humor, Horror, or Both of the scene!
        // =====================================================================
        let situationalFocus = '';
        let sceneTone = 'horror'; // 'humor' | 'horror' | 'humor_horror' | 'victory'
        let toneBadge = '😱 Dungeon Horror';
        const monsterNamesStr = visibleMonsters.map(m => m.name).join(', ');
        const combinedRecent = `${notableDeeds.join(' ')} ${narrativeText} ${monsterNamesStr} ${killedBy}`.toLowerCase();

        const hasHumorousFoe = /\b(newt|grid bug|jackal|rat|kobold|bat|floating eye|mold|jelly|mushroom|urchin|beggar|drunk|squint-eyed|thief|cutpurse|vagabond|idiot|drool|filthy|hobbit|chicken|worm|cockroach|gecko|toad|frog|squirrel|leprechaun|nymph|monkey|imp|quasit|homunculus)\b/i.test(combinedRecent);
        const hasBizarreOrTheft = /\b(vomit|drool|giggle|babble|weep|begs|insult|mock|jeer|steal|stolen|purse feels lighter|fountain|sink|quaff|stub|squeaky|hallucinat|unreal)\b/i.test(combinedRecent) ||
            (activeEv && ['CREATURE_BIZARRE_ACTION', 'CREATURE_THEFT', 'CREATURE_INSULT', 'CREATURE_BEG', 'SACRED_SHRINE'].includes(activeEv.type));
        const hasEldritchOrBossHorror = /\b(dragon|balrog|lich|nazgul|ringwraith|demon|vampire|wraith|phantom|ghost|horror|mind flayer|illithid|beholder|hydra|troll|ogre|giant|hound|sauron|morgoth|carcharoth|serpent|cyberdemon|arch-vile|yendor|ancient|greater|lord|prince|queen|king|unique|omens of death|murderous)\b/i.test(combinedRecent) ||
            (activeEv && ['MORTAL_PERIL', 'UNIQUE_SPOTTED', 'UNIQUE_SLAIN'].includes(activeEv.type));
        const hasSeverePerilOrAffliction = hpRatio < 0.40 || isCut || isPoisoned || isBlind || isConfused || isAfraid || isStunned;

        if (mode === 'death') {
            const recentFoe = (killedBy && killedBy !== 'mortal wounds')
                ? killedBy
                : (visibleMonsters.length > 0 ? visibleMonsters[0].name : (notableDeeds[notableDeeds.length - 1] || 'an abyssal dungeon menace'));
            const isHumorousKiller = /newt|grid bug|jackal|rat|kobold|bat|floating eye|mold|jelly|mushroom|urchin|beggar|drunk|squint|thief|cutpurse|vagabond|idiot|drool|filthy|starv|hunger|sink|fountain|chok/i.test(`${killedBy} ${recentFoe} ${combinedRecent}`);
            sceneTone = isHumorousKiller ? 'humor_horror' : 'horror';
            toneBadge = isHumorousKiller ? '🎭 Tragicomic YASD Demise' : '☠ YASD Dark-Fantasy Demise';
            situationalFocus = isHumorousKiller
                ? `Darkly comedic & iconic "Yet Another Stupid Death" (YASD) dark-fantasy illustration! Depict ${name} the ${race} ${heroClass} caught in an absurd, tragicomic final stand against ${recentFoe} in ${locationLabel}, blending classic roguelike irony with dramatic chiaroscuro torchlight, expressive reaction, scattered gold coins, and rich subterranean detail.`
                : `Epic dark-fantasy final stand ("Yet Another Stupid Death" / YASD) painting! Depict the valiant hero ${name} the ${race} ${heroClass} overwhelmed by the towering silhouette of ${recentFoe} in ${locationLabel}, with splintered shield, scattered gold coins, glowing arcane embers, and dramatic abyssal shadows in the flickering torchlight.`;
        } else if (mode === 'victory') {
            sceneTone = 'victory';
            toneBadge = '👑 Immortal Ascension';
            situationalFocus = `Triumphant mythic ascension! Depict ${name} the ${race} ${heroClass} raising the ultimate relic aloft in golden celestial light as dungeon shadows recoil into the abyss.`;
        } else if (visibleMonsters.length === 0 && visibleAllies.length > 0) {
            sceneTone = 'humor_horror';
            toneBadge = `🐾 Faithful ${visibleAllies[0].name}`;
            const pet = visibleAllies[0];
            situationalFocus = `Heartwarming yet atmospheric dark-fantasy dungeon bond! Depict ${name} the ${race} ${heroClass} in ${locationLabel} alongside their faithful companion ${pet.name}${pet.visualDesc ? ` (${pet.visualDesc})` : ''}, illuminated by warm brass lantern light against towering subterranean stone arches.`;
        } else if ((hasHumorousFoe || hasBizarreOrTheft) && (hasSeverePerilOrAffliction || hasEldritchOrBossHorror)) {
            sceneTone = 'humor_horror';
            toneBadge = '🎭 Peril & Dark Comedy';
            const foeDesc = visibleMonsters.length ? visibleMonsters[0].name : 'dungeon menaces';
            situationalFocus = `Atmospheric tragicomic dark-fantasy scene blending subterranean peril and roguelike wit! Depict ${name} the ${race} ${heroClass} (${condition}) caught in a chaotic predicament with ${foeDesc} (${notableDeeds[notableDeeds.length - 1] || 'chaos in the dark'}), with wide-eyed expression, scattered potions and coins, and dramatic torchlit shadows closing in.`;
        } else if (hasBizarreOrTheft || hasHumorousFoe) {
            sceneTone = 'humor';
            toneBadge = '🃏 Dungeon Comedy';
            const foeDesc = visibleMonsters.length ? visibleMonsters[0].name : 'an eccentric dungeon denizen';
            situationalFocus = `Witty, darkly comedic roguelike fantasy vignette! Depict the heavily armed ${name} the ${race} ${heroClass} in an absurd, expressive encounter with ${foeDesc} (${notableDeeds[notableDeeds.length - 1] || 'dungeon shenanigans'}), highlighting the hilarious scale contrast, expressive character acting, and classic tabletop RPG charm.`;
        } else if (isConfused || isBlind || isAfraid || isStunned) {
            sceneTone = 'humor_horror';
            toneBadge = '🎭 Peril & Panic';
            situationalFocus = `Dramatic dark-fantasy dungeon predicament! Depict ${name} staggering under ${isConfused ? 'swirling arcane confusion' : (isBlind ? 'sudden pitch-black blindness' : (isAfraid ? 'overwhelming dread' : 'reeling concussive shock'))} with expressive body language while ${visibleMonsters.length ? `the monstrous ${visibleMonsters[0].name} looms in the torchlight` : 'feeling along the cold carved stone wall as glowing eyes watch from the dark'}.`;
        } else if (hpRatio < 0.40 || isCut || isPoisoned || hasEldritchOrBossHorror) {
            sceneTone = 'horror';
            toneBadge = '😱 Subterranean Peril';
            const threatName = visibleMonsters.length ? visibleMonsters[0].name : 'lurking abyssal shadows';
            situationalFocus = `High-contrast dark-fantasy survival drama! Depict ${name} the ${race} ${heroClass} weathered and defiant in a ancient stone vault, facing the towering menace of ${threatName} as flickering torchlight casts long dramatic shadows across weathered flagstones.`;
        } else if (visibleMonsters.length > 0) {
            sceneTone = 'humor_horror';
            toneBadge = '⚔ Dark-Fantasy Clash';
            situationalFocus = `Cinematic dark-fantasy battle illustration! Depict ${name} the ${race} ${heroClass} mid-clash against ${visibleMonsters.map(m => m.name).join(' and ')}${visibleAllies.length ? ` alongside loyal ${visibleAllies[0].name}` : ''}, capturing dramatic rim lighting, dynamic weapon arcs, and atmospheric subterranean scale.`;
        } else {
            sceneTone = depth === 0 ? 'humor' : 'humor_horror';
            toneBadge = depth === 0 ? 'Town Shenanigans' : 'Subterranean Delve';
            situationalFocus = depth === 0
                ? `Wry dark-fantasy town vignette! Depict ${name} the ${race} ${heroClass} in ${locationLabel}, weighed down by an assortment of dungeon gear and clutching their gold purse tightly while eyeing eccentric townsfolk and lantern-lit timber storefronts.`
                : `Atmospheric dark-fantasy dungeon exploration painting! Depict ${name} the ${race} ${heroClass} advancing cautiously through ${locationLabel} past ancient carved pillars${visibleItems.length ? ` toward ${visibleItems[0]} glinting in the torchlight` : ''}, as glowing eyes watch from the oppressive darkness.`;
        }

        const cleanGearNames = gearBadges
            .map(g => g.replace(/^[^\w\u3000-\u9faf]+/, '').replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim())
            .filter(Boolean);
        const gearDesc = cleanGearNames.length > 0
            ? `Wielding and wearing: ${cleanGearNames.slice(0, 4).join(', ')}${classVisualAttire ? ` (${classVisualAttire})` : ''}.`
            : (classVisualAttire ? `Attire and gear: ${classVisualAttire}.` : 'Clad in weathered adventurer armor and carrying a steel blade.');

        const isIronicLowDepthDeath = (mode === 'death') && (
            depth <= 5 ||
            /crow|raven|urchin|beggar|idiot|newt|grid bug|floating eye|kobold|rat|mouse|mold|jelly|mushroom|chicken|worm|bat|maggot|bullroarer|dog|puppy|cat|bee|ant|centipede|frog|toad|starv|trap|poison|chok/i.test(killedBy || '')
        );
        const artDirection = isIronicLowDepthDeath
            ? `A richly detailed dark-fantasy oil painting and Gustave Doré woodcut crosshatch illustration capturing the iconic roguelike "Yet Another Stupid Death" (YASD) tragicomedy: depict the ironic physical chaos of ${name} the Level ${level} ${race} ${heroClass} in an undignified final stand against ${killedBy || 'a lowly dungeon nuisance'} in ${locationLabel}. Show dramatic chiaroscuro torchlight, scattered gear, rim lighting, and expressive fantasy creatures.`
            : `A viral-quality, collector-grade dark-fantasy oil and ink masterwork in the style of classical chiaroscuro oil painting and Gustave Doré woodcut engraving, with dramatic rim lighting, warm flickering torchlight against deep obsidian shadows, and dynamic heroic composition. ${situationalFocus}`;

        const cr = (realm === 'ryod' && typeof window !== 'undefined' && window.ChronicleRyod) || (realm === 'ryod' && typeof ChronicleRyod !== 'undefined' ? ChronicleRyod : null);
        const ryodSketchNote = (cr && typeof cr.buildSceneSketchDirective === 'function')
            ? cr.buildSceneSketchDirective((typeof window !== 'undefined' && window.__activeRyodBlueprint) || null, frame || null)
            : '';
        const prompt = `${artDirection} Character: a ${race} ${heroClass} (${condition}, ${statTraits}). Setting: ${locationLabel}, ${realmAtmosphere} ${ryodSketchNote ? ryodSketchNote + ' ' : ''}${gearDesc} ${alliesDesc} ${monstersDesc} Narrative moment: “${narrativeText}”. Full-bleed dark-fantasy painting ONLY — strictly NO text, NO words, NO letters, NO numbers, NO stat sheets, NO UI frames, NO banners, and NO watermarks anywhere in the image.`;

        const heroObj = {
            name,
            race,
            class: heroClass,
            title,
            level,
            hp,
            hp_max,
            mp,
            mp_max,
            depth,
            condition,
            stats,
            statBadges,
            vitals,
            statusBadges,
            god: p.god || null
        };

        const heroSummary = {
            name,
            race,
            class: heroClass,
            level,
            depth,
            locationLabel,
            condition,
            mode,
            sceneTone,
            toneBadge,
            killedBy,
            stats: statBadges,
            status: statusBadges,
            gearBadges,
            inventory: inventoryHighlights,
            history: historyTimeline,
            allies: visibleAllies.map(a => a.name),
            monsters: visibleMonsters.map(m => m.name)
        };

        return {
            realm,
            mode,
            sceneTone,
            toneBadge,
            killedBy,
            situationalFocus,
            hero: heroObj,
            heroSummary,
            stats,
            statBadges,
            statTraits,
            vitals,
            statusBadges,
            statusVisuals,
            inventoryHighlights,
            originSummary,
            historyTimeline,
            notableDeeds,
            storyArc,
            locationLabel,
            condition,
            gearBadges,
            visibleAllies,
            visibleMonsters,
            visibleItems,
            narrativeText,
            prompt
        };
    }

    renderMasterworkCanvasSketch(ctxData) {
        const YSC = (typeof window !== 'undefined' && window.YasdSketchComposer) || (typeof globalThis !== 'undefined' && globalThis.YasdSketchComposer) || null;
        if (YSC && typeof YSC.renderMasterworkCanvasSketch === 'function') {
            return YSC.renderMasterworkCanvasSketch(ctxData);
        }
        return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    }

    async preWarmActiveSceneSketch(frame, beat = null) {
        // Sovereign Protector Budget Invariant (WS70):
        // Never fire unclicked background /api/chronicle/sketch requests; pre-bake the 0ms local Doré canvas engraving only while Chronicle is open.
        const hostEl = this.windowEl || this.drawerEl;
        if (hostEl && hostEl.classList && (hostEl.classList.contains('hidden') || hostEl.classList.contains('collapsed') || hostEl.classList.contains('minimized') || !hostEl.classList.contains('active'))) return null;
        const activeFrame = frame || this.lastFrame;
        if (!activeFrame || !activeFrame.player) return null;
        const ctxData = this.buildHeroSketchContext(beat, { mode: 'action', frame: activeFrame });
        const sceneKey = `${ctxData.realm}:${ctxData.locationLabel}`;
        if (this._preWarmedSceneKey === sceneKey && this._preWarmedLocalEngravingUrl) {
            return this._preWarmedLocalEngravingUrl;
        }
        this._preWarmedSceneKey = sceneKey;
        this._preWarmedSceneUrl = null;
        this._preWarmedScenePromise = null;
        this._preWarmedLocalEngravingUrl = this.renderMasterworkCanvasSketch(ctxData);
        return this._preWarmedLocalEngravingUrl;
    }

    async preWarmDeathSketch(frame, event = null) {
        // Sovereign Protector Budget Invariant (WS70):
        // Pre-warm the 0ms local Masterwork Doré Canvas Engraving in critical peril with zero unclicked paid API calls.
        void event;
        const ctxData = this.buildHeroSketchContext(null, { mode: 'death', frame: frame || this.lastFrame });
        this._preWarmedDeathCtx = ctxData;
        this._preWarmedDeathPromise = null;
        this._preWarmedDeathUrl = null;
        this._preWarmedDeathEngravingUrl = this.renderMasterworkCanvasSketch(ctxData);
        return this._preWarmedDeathEngravingUrl;
    }

    async renderDeathSketchIntoModal(frame, requestAi = false, options = {}) {
        try {
            const forceRefresh = Boolean(options && options.forceRefresh);
            const p = (frame && frame.player) || {};
            const mode = (frame && frame.victory) || p.winner || p.total_winner ? 'victory' : 'death';
            const ctxData = this.buildHeroSketchContext(null, { mode, frame });
            this._lastDeathCtx = ctxData;
            if (forceRefresh) this._preWarmedDeathUrl = null;

            const imgEl = typeof document !== 'undefined' && document.getElementById('death-sketch-img');
            const loaderEl = typeof document !== 'undefined' && document.getElementById('death-sketch-loader');
            const statusEl = typeof document !== 'undefined' && document.getElementById('death-sketch-status');
            const regenBtnEl = typeof document !== 'undefined' && document.getElementById('btn-death-regen-sketch');

            const bindDeathImage = (imageUrl, modelLabel = 'Gemini', allowPaintClick = false, isEngraving = false, customStatus = '') => {
                this._lastDeathSketchUrl = imageUrl;
                if (imgEl) {
                    imgEl.onload = () => {
                        if (loaderEl) loaderEl.style.display = 'none';
                        imgEl.style.display = 'block';
                        imgEl.style.opacity = '1';
                    };
                    imgEl.src = imageUrl;
                    imgEl.style.display = 'block';
                    imgEl.style.opacity = '1';
                    if (loaderEl) loaderEl.style.display = 'none';
                    imgEl.style.cursor = 'pointer';
                    imgEl.onclick = () => {
                        this.openSketchLightbox(
                            this._lastDeathSketchUrl || imageUrl,
                            `${mode === 'victory' ? '👑 Ascension' : '☠ YASD Sketch'}: ${ctxData.hero.name} — ${ctxData.locationLabel}`,
                            ctxData.narrativeText,
                            ctxData.gearBadges,
                            ctxData.statBadges,
                            ctxData.statusBadges,
                            ctxData.historyTimeline,
                            statusEl ? statusEl.textContent : '',
                            { isDeath: true }
                        );
                    };
                }
                if (this.sketchModal && !this.sketchModal.classList.contains('hidden')) {
                    if (this.sketchModalImg) this.sketchModalImg.src = imageUrl;
                    if (this.btnDownloadSketchPng) this.btnDownloadSketchPng.href = imageUrl;
                }
                if (regenBtnEl && regenBtnEl.style) {
                    regenBtnEl.style.display = 'inline-block';
                    regenBtnEl.textContent = isEngraving ? '✨ Paint AI Illustration' : '🔄 Regenerate AI Illustration';
                    regenBtnEl.onclick = () => this.renderDeathSketchIntoModal(frame, true, { forceRefresh: true });
                }
                if (statusEl) {
                    if (customStatus) {
                        statusEl.style.cursor = allowPaintClick ? 'pointer' : 'default';
                        statusEl.textContent = customStatus;
                        statusEl.onclick = allowPaintClick ? () => this.renderDeathSketchIntoModal(frame, true, { forceRefresh: true }) : null;
                    } else if (isEngraving) {
                        statusEl.style.cursor = 'pointer';
                        statusEl.textContent = mode === 'victory'
                            ? '📜 Local Woodcut Engraving — Click ✨ Paint AI Illustration'
                            : '📜 Local Woodcut Engraving — Click ✨ Paint AI Illustration';
                        statusEl.onclick = () => this.renderDeathSketchIntoModal(frame, true, { forceRefresh: true });
                    } else {
                        statusEl.style.cursor = 'default';
                        statusEl.onclick = null;
                        statusEl.textContent = `✨ AI Illustrated Scene (${modelLabel} — Click Image to Expand)`;
                    }
                }
            };

            if (!forceRefresh && mode === 'death' && this._preWarmedDeathUrl) {
                bindDeathImage(this._preWarmedDeathUrl, this._preWarmedDeathModel || 'Gemini', false, false);
                return this._preWarmedDeathUrl;
            }

            const immediateEngravingUrl = this._preWarmedDeathEngravingUrl || this.renderMasterworkCanvasSketch(ctxData);
            if (!requestAi) {
                if (immediateEngravingUrl) bindDeathImage(immediateEngravingUrl, 'Chronicle Engraving', true, true);
                return immediateEngravingUrl;
            }
            if (immediateEngravingUrl && imgEl) {
                imgEl.src = immediateEngravingUrl;
                imgEl.style.display = 'block';
                imgEl.style.opacity = '0.45';
            }
            if (loaderEl) loaderEl.style.display = 'flex';
            if (regenBtnEl && regenBtnEl.style) regenBtnEl.style.display = 'none';
            if (statusEl) {
                statusEl.style.cursor = 'default';
                statusEl.onclick = null;
                statusEl.textContent = mode === 'victory'
                    ? '✨ Illuminating Ascension Masterwork...'
                    : '🎨 Painting AI Memorial Illustration...';
            }

            const headers = { 'Content-Type': 'application/json' };
            const byok = (this.llm && this.llm.apiKey) || ((this.llm && typeof this.llm.getApiKey === 'function') ? this.llm.getApiKey('gemini') : '');
            if (byok) headers['x-goog-api-key'] = byok;
            const res = await fetch('/api/chronicle/sketch', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    realm: ctxData.realm,
                    prompt: ctxData.prompt,
                    heroSummary: ctxData.heroSummary,
                    forceRefresh
                })
            });
            let apiErr = res.ok ? 'AI sketch unavailable' : `HTTP ${res.status}`;
            if (res.ok) {
                const json = await res.json();
                if (json && json.ok && json.imageUrl) {
                    this._preWarmedDeathUrl = json.imageUrl;
                    this._preWarmedDeathModel = json.model || 'Gemini';
                    bindDeathImage(json.imageUrl, json.model || 'Gemini', false, false);
                    return json.imageUrl;
                }
                const detail = json && ((json.error && json.error.message) || (typeof json.error === 'string' && json.error) || json.reason);
                if (detail) apiErr = String(detail).slice(0, 64);
            }

            if (loaderEl) loaderEl.style.display = 'none';
            if (immediateEngravingUrl) {
                bindDeathImage(
                    immediateEngravingUrl,
                    'Local Woodcut',
                    true,
                    true,
                    `📜 Local Woodcut Engraving (AI unavailable: ${apiErr} — Click 🔄 to retry)`
                );
                return immediateEngravingUrl;
            }
            if (statusEl) {
                statusEl.textContent = '⚠ AI Illustrator busy — Click here to retry YASD Painting';
                statusEl.style.cursor = 'pointer';
                statusEl.onclick = () => this.renderDeathSketchIntoModal(frame, true, { forceRefresh: true });
            }
            return null;
        } catch (_) {
            const loaderEl = typeof document !== 'undefined' && document.getElementById('death-sketch-loader');
            if (loaderEl) loaderEl.style.display = 'none';
            return this._lastDeathSketchUrl || null;
        }
    }

    async downloadYasdShareCard(frame, customCtx = null, customSketchSrc = null) {
        const YSC = (typeof window !== 'undefined' && window.YasdSketchComposer) || (typeof globalThis !== 'undefined' && globalThis.YasdSketchComposer) || null;
        if (YSC && typeof YSC.downloadYasdShareCard === 'function') {
            return YSC.downloadYasdShareCard(this, frame, customCtx, customSketchSrc);
        }
    }

    async promptHeroActionSketch(overrideBeat = null, options = {}) {
        const isAuto = Boolean(options && options.autoTriggered);
        if (isAuto) {
            return;
        }
        const forceRefresh = Boolean(options && options.forceRefresh);
        this._lastActiveSketchBeat = overrideBeat;
        if (this._sketchAbortController) {
            try { this._sketchAbortController.abort(); } catch (_) {}
            this._sketchAbortController = null;
        }
        const reqId = ++this._sketchReqSeq;
        this._lastHeroSketchTime = Date.now();

        const ctxData = this.buildHeroSketchContext(overrideBeat, options);
        const placeholderUrl = this.renderMasterworkCanvasSketch(ctxData);
        this._lastActiveSketchCtx = ctxData;
        if (forceRefresh) this._preWarmedSceneUrl = null;

        const sketchBtn = this.btnSketch || document.getElementById('chronicle-sketch-btn');
        if (sketchBtn) sketchBtn.classList.add('is-voicing');

        if (!this.visible) {
            this.showWindow();
        }

        const cardEl = document.createElement('div');
        cardEl.className = 'chronicle-sketch-card';
        cardEl.setAttribute('data-non-playlist', 'true');

        const cleanFilename = (ctxData.hero.name || 'angband3d-hero-sketch').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const quoteSnippet = (ctxData.narrativeText || '').replace(/\s+/g, ' ').trim();
        const displayQuote = quoteSnippet.length > 120 ? quoteSnippet.slice(0, 117) + '...' : quoteSnippet;
        const toneTitle = ctxData.toneBadge || '🎨 Hero Action Sketch';

        cardEl.innerHTML = `
            <div class="chronicle-sketch-card-header">
                <span class="chronicle-sketch-title">${this.escapeHtml(toneTitle)} — ${this.escapeHtml(ctxData.hero.name)}</span>
                <span class="chronicle-sketch-badge">${this.escapeHtml(ctxData.locationLabel)}</span>
            </div>
            <div class="chronicle-sketch-img-wrap">
                <div class="sketch-loading-placeholder">
                    <div class="sketch-loading-spinner"></div>
                    <div class="sketch-loading-label">🎨 Illuminating ${this.escapeHtml(toneTitle)}...</div>
                </div>
                <img class="chronicle-sketch-card-img chronicle-sketch-img" style="display:none;" alt="Hero Action Sketch" />
                <div class="chronicle-sketch-overlay-actions">
                    <button type="button" class="btn-sketch-expand chronicle-sketch-expand-btn chronicle-ctrl-btn" title="Expand Fullscreen Lightbox">🔍 Expand</button>
                    <a class="btn-sketch-save chronicle-ctrl-btn" download="${this.escapeHtml(cleanFilename)}.png" href="${placeholderUrl}">⬇ Save PNG</a>
                </div>
            </div>
            <div class="chronicle-sketch-card-status">🎨 Painting ${this.escapeHtml(toneTitle)} with Gemini...</div>
            <div class="chronicle-sketch-caption">
                <p class="chronicle-sketch-quote">“${this.escapeHtml(displayQuote)}”</p>
            </div>
        `;

        const cardImg = cardEl.querySelector('.chronicle-sketch-card-img');
        const cardLoader = cardEl.querySelector('.sketch-loading-placeholder');
        const cardStatusEl = cardEl.querySelector('.chronicle-sketch-card-status');
        const expandBtn = cardEl.querySelector('.btn-sketch-expand');
        const saveLink = cardEl.querySelector('.btn-sketch-save');

        if (cardImg && cardImg.style) {
            cardImg.style.display = 'none';
        }

        const revealCardImage = (url) => {
            if (!cardImg) return;
            cardImg.onload = () => {
                if (cardLoader) cardLoader.style.display = 'none';
                cardImg.style.display = 'block';
                cardImg.style.opacity = '1';
            };
            cardImg.src = url;
            cardImg.style.display = 'block';
            cardImg.style.opacity = '1';
            if (cardLoader) cardLoader.style.display = 'none';
        };

        const openLightboxForCard = (statusOverride = '', isLoading = false, stageText = '') => {
            const currentSrc = isLoading
                ? ''
                : ((cardImg && cardImg.getAttribute('src')) || this._lastActiveSketchUrl || placeholderUrl);
            const currentStatus = statusOverride || (cardStatusEl && cardStatusEl.textContent) || `✨ ${toneTitle}`;
            this._lastActiveSketchCtx = ctxData;
            if (!isLoading && currentSrc) {
                this._lastActiveSketchUrl = currentSrc;
            }
            this.openSketchLightbox(
                currentSrc,
                `${toneTitle} — ${ctxData.hero.name} (${ctxData.locationLabel})`,
                displayQuote,
                ctxData.gearBadges,
                ctxData.statBadges,
                ctxData.statusBadges,
                ctxData.historyTimeline,
                currentStatus,
                { isLoading, stageText }
            );
        };

        if (expandBtn) {
            expandBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const hasResolvedImg = Boolean(cardImg && cardImg.getAttribute('src'));
                if (this._isSketchGenerating && !hasResolvedImg) {
                    this._sketchModalDismissedByUser = false;
                    openLightboxForCard('🎨 Illuminating Scene...', true);
                } else {
                    openLightboxForCard();
                }
            });
        }
        if (cardImg) cardImg.addEventListener('click', (e) => { e.preventDefault(); openLightboxForCard(); });

        if (this.listEl) {
            this.listEl.appendChild(cardEl);
            this._syncPlaylistDomIndices();
            if (this.scrollEl) {
                this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
            }
        }

        if (this.statusTextEl) {
            this.statusTextEl.textContent = `${toneTitle}: Sketching ${ctxData.hero.name}...`;
        }
        this.showHudToast(`${toneTitle}: Painting ${ctxData.hero.name || 'Hero'} at ${ctxData.locationLabel || 'Dungeon'}...`);

        const sceneKey = `${ctxData.realm}:${ctxData.locationLabel}`;
        if (!forceRefresh && this._preWarmedSceneKey === sceneKey && this._preWarmedSceneUrl) {
            const warmUrl = this._preWarmedSceneUrl;
            const warmModel = this._preWarmedSceneModel || 'gemini-nano-banana-2.1';
            this._lastActiveSketchUrl = warmUrl;
            revealCardImage(warmUrl);
            if (saveLink) saveLink.href = warmUrl;
            const doneStatus = `✨ AI Illustrated Scene (${warmModel} — Click to Expand)`;
            if (cardStatusEl) cardStatusEl.textContent = doneStatus;
            openLightboxForCard(doneStatus, false);
            if (sketchBtn) sketchBtn.classList.remove('is-voicing');
            return;
        }

        if (this._sketchProgressTimer) {
            clearInterval(this._sketchProgressTimer);
            this._sketchProgressTimer = null;
        }
        this._sketchModalDismissedByUser = false;
        this._isSketchGenerating = true;

        // Immediately (0ms) open #chronicle-sketch-modal in Illuminating Scene loading state
        openLightboxForCard(
            `🎨 Illuminating ${toneTitle}...`,
            true,
            'Illuminating Scene — Composing hero & silhouette...'
        );

        const sketchStartMs = Date.now();
        const getDocEl = (id) => (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById(id)
            : null;
        const sketchTimerId = setInterval(() => {
            const elapsedSec = Math.max(0.1, (Date.now() - sketchStartMs) / 1000);
            const timerEl = getDocEl('chronicle-sketch-timer');
            const stageEl = getDocEl('chronicle-sketch-stage');
            const progressFillEl = getDocEl('chronicle-sketch-progress-fill');
            if (timerEl) {
                timerEl.textContent = `${elapsedSec.toFixed(1)}s elapsed`;
            }
            if (progressFillEl && progressFillEl.style) {
                const pct = Math.min(88, Math.max(15, Math.round(15 + 73 * (1 - Math.exp(-elapsedSec / 2.2)))));
                progressFillEl.style.width = `${pct}%`;
            }
            if (stageEl) {
                if (elapsedSec < 1.0) {
                    stageEl.textContent = 'Illuminating Scene — Composing hero & silhouette...';
                } else if (elapsedSec < 2.2) {
                    stageEl.textContent = 'Inking chiaroscuro stonework & torchlight...';
                } else if (elapsedSec < 4.0) {
                    stageEl.textContent = 'Rendering arms, relics & atmospheric detail...';
                } else {
                    stageEl.textContent = 'Finalizing dark-fantasy engraving plates...';
                }
            }
        }, 100);
        this._sketchProgressTimer = sketchTimerId;

        const primarySketchModel = 'gemini-nano-banana-2.1';
        const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        this._sketchAbortController = abortCtrl;
        const reqHeaders = { 'Content-Type': 'application/json' };
        const byok = (this.llm && this.llm.apiKey) || ((this.llm && typeof this.llm.getApiKey === 'function') ? this.llm.getApiKey('gemini') : '');
        if (byok) reqHeaders['x-goog-api-key'] = byok;

        (async () => {
            try {
                if (this._preWarmedSceneKey === sceneKey && this._preWarmedScenePromise) {
                    const awaitedWarmUrl = await this._preWarmedScenePromise;
                    if (reqId !== this._sketchReqSeq) return;
                    if (awaitedWarmUrl) {
                        this._lastActiveSketchUrl = awaitedWarmUrl;
                        revealCardImage(awaitedWarmUrl);
                        if (saveLink) saveLink.href = awaitedWarmUrl;
                        const doneStatus = `🎨 Illustrated by ${this._preWarmedSceneModel || primarySketchModel} (Click to Expand)`;
                        if (cardStatusEl) cardStatusEl.textContent = doneStatus;
                        if (!this._sketchModalDismissedByUser) {
                            openLightboxForCard(doneStatus, false);
                        }
                        return;
                    }
                }

                const res = await fetch('/api/chronicle/sketch', {
                    method: 'POST',
                    headers: reqHeaders,
                    signal: abortCtrl ? abortCtrl.signal : undefined,
                    body: JSON.stringify({
                        realm: ctxData.realm,
                        prompt: ctxData.prompt,
                        heroSummary: ctxData.heroSummary,
                        forceRefresh
                    })
                });
                if (reqId !== this._sketchReqSeq) return;
                let busyDetail = res.ok ? 'AI sketch unavailable' : `HTTP ${res.status}`;
                if (res.ok) {
                    const json = await res.json();
                    if (reqId !== this._sketchReqSeq) return;
                    if (json && json.ok && json.imageUrl) {
                        const resolvedModel = json.model || primarySketchModel;
                        this._lastActiveSketchUrl = json.imageUrl;
                        this._preWarmedSceneKey = sceneKey;
                        this._preWarmedSceneUrl = json.imageUrl;
                        this._preWarmedSceneModel = resolvedModel;
                        revealCardImage(json.imageUrl);
                        if (saveLink) saveLink.href = json.imageUrl;
                        const doneStatus = `✨ AI Illustrated Scene (${resolvedModel} — Click to Expand)`;
                        if (cardStatusEl) cardStatusEl.textContent = doneStatus;
                        if (!this._sketchModalDismissedByUser) {
                            openLightboxForCard(doneStatus, false);
                        }
                        if (this.statusTextEl) {
                            this.statusTextEl.textContent = `✨ ${toneTitle} Rendered (${resolvedModel})`;
                        }
                        return;
                    }
                    const detail = json && ((json.error && json.error.message) || (typeof json.error === 'string' && json.error) || json.reason);
                    if (detail) busyDetail = String(detail).slice(0, 64);
                }

                if (reqId !== this._sketchReqSeq) return;
                revealCardImage(placeholderUrl);
                const fallbackStatus = `📜 Local Woodcut Engraving (AI busy: ${busyDetail} — Click 🔄 Regenerate AI to retry)`;
                if (cardStatusEl) cardStatusEl.textContent = fallbackStatus;
                if (!this._sketchModalDismissedByUser) {
                    openLightboxForCard(fallbackStatus, false);
                }
            } catch (err) {
                if ((err && err.name === 'AbortError') || reqId !== this._sketchReqSeq) return;
                revealCardImage(placeholderUrl);
                const fallbackStatus = '📜 Local Woodcut Engraving (AI offline — Click 🔄 Regenerate AI to retry)';
                if (cardStatusEl) cardStatusEl.textContent = fallbackStatus;
                if (!this._sketchModalDismissedByUser) {
                    openLightboxForCard(fallbackStatus, false);
                }
            } finally {
                clearInterval(sketchTimerId);
                if (this._sketchProgressTimer === sketchTimerId) {
                    this._sketchProgressTimer = null;
                }
                if (reqId === this._sketchReqSeq) {
                    if (this._sketchAbortController === abortCtrl) {
                        this._sketchAbortController = null;
                    }
                    this._isSketchGenerating = false;
                    if (sketchBtn) sketchBtn.classList.remove('is-voicing');
                }
            }
        })();
    }

    onVocalStateChanged(state, telemetry = {}) {
        this.isVoiceLoading = (state === 'loading');

        // Update Header Vocal Pill
        if (this.vocalPillEl) {
            if (this._pillInterruptedTimeout) {
                clearTimeout(this._pillInterruptedTimeout);
                this._pillInterruptedTimeout = null;
            }

            if (state === 'loading') {
                this.vocalPillEl.className = 'chronicle-vocal-pill loading';
                this.vocalPillEl.innerHTML = '<span class="voice-loading-spinner-micro"></span> Voicing...';
                this.vocalPillEl.style.display = 'inline-flex';
                this.vocalPillEl.title = telemetry.details || 'Synthesizing voice with Gemini...';
            } else if (state === 'speaking') {
                this.vocalPillEl.className = 'chronicle-vocal-pill speaking';
                this.vocalPillEl.innerHTML = '<span class="voice-wave-anim"><span></span><span></span><span></span></span> Speaking';
                this.vocalPillEl.style.display = 'inline-flex';
                this.vocalPillEl.title = `Voicing: ${telemetry.role || 'narrator'}`;
            } else if (state === 'interrupted') {
                this.vocalPillEl.className = 'chronicle-vocal-pill interrupted';
                this.vocalPillEl.innerHTML = '<svg class="menu-svg" aria-hidden="true"><use href="#ico-bolt"/></svg> Interrupted';
                this.vocalPillEl.style.display = 'inline-flex';
                this.vocalPillEl.title = `Voice interrupted: ${telemetry.reason || 'action'}`;
                this._pillInterruptedTimeout = setTimeout(() => {
                    if (this.vocalPillEl && this.vocalPillEl.classList.contains('interrupted')) {
                        this.vocalPillEl.style.display = 'none';
                        this.vocalPillEl.className = 'chronicle-vocal-pill idle';
                    }
                }, 2500);
            } else {
                this.vocalPillEl.className = 'chronicle-vocal-pill idle';
                this.vocalPillEl.style.display = 'none';
            }
        }

        // Update Top Bar Tome Button Visual Flare
        const navButtons = [this.navBtn, this.pauseNavBtn].filter(Boolean);
        for (const btn of navButtons) {
            btn.classList.toggle('is-loading-voice', state === 'loading');
            btn.classList.toggle('is-voicing', state === 'speaking');
            if (state === 'interrupted') {
                btn.classList.add('is-interrupted-voice');
                setTimeout(() => {
                    if (btn) btn.classList.remove('is-interrupted-voice');
                }, 2200);
            }
        }

        // 3D HUD Toast notifications for non-intrusive awareness during first-person exploration
        if (state === 'loading') {
            this.showHudToast('Voicing chronicle with Gemini...', 3000);
        } else if (state === 'interrupted') {
            const reasonText = telemetry.reason === 'handoff' ? 'New event preempted voice' : 'Action interrupted voice';
            this.showHudToast(`${reasonText}`, 3000);
            this.markCurrentBeatInterrupted(telemetry.reason || 'handoff');
        }
    }

    markCurrentBeatInterrupted(reason = 'handoff', skippedSummary = null) {
        if (!this.listEl) return;
        const currentIdx = (typeof this.currentBeatIndex === 'number') ? this.currentBeatIndex : -1;
        const activeCard = (currentIdx >= 0 ? this.listEl.querySelector(`[data-beat-index="${currentIdx}"]`) : null) ||
                           this.listEl.querySelector('.flowing-paragraph-block.narrating-active') ||
                           this.listEl.querySelector('.flowing-paragraph-block.is-playing') ||
                           this.listEl.lastElementChild;
        if (!activeCard) return;

        activeCard.classList.add('is-interrupted');
        activeCard.classList.remove('narrating-active', 'is-playing');

        // Header badge
        const headerEl = activeCard.querySelector('.flowing-paragraph-header');
        if (headerEl && !headerEl.querySelector('.badge-interrupted')) {
            const badge = document.createElement('span');
            badge.className = 'badge-interrupted';
            const extra = skippedSummary ? ` (+${skippedSummary})` : '';
            badge.textContent = `Interrupted${extra}`;
            badge.title = 'Dialogue/narration cut short by rapid combat or movement';
            const actionsEl = headerEl.querySelector('.flowing-paragraph-actions') || headerEl.querySelector('.flow-play-btn');
            if (actionsEl && actionsEl.parentNode === headerEl) {
                headerEl.insertBefore(badge, actionsEl);
            } else {
                headerEl.appendChild(badge);
            }
        }

        // Dialogue note
        const dialogueEl = activeCard.querySelector('.chapter-dialogue');
        if (dialogueEl && !activeCard.querySelector('.dialogue-cut-short-note')) {
            const note = document.createElement('div');
            note.className = 'dialogue-cut-short-note';
            note.innerHTML = '<em>— Voice trailed off as the battle pressed onward —</em>';
            dialogueEl.appendChild(note);
        }
    }

    /**
     * Dismisses the non-modal 3D entity inspection popover without affecting keyboard focus.
     */
    updatePinUI() {
        if (this.windowEl) {
            this.windowEl.classList.toggle('is-pinned', Boolean(this.isPinned));
        }
        if (this.btnPin) {
            this.btnPin.classList.toggle('is-pinned', Boolean(this.isPinned));
            this.btnPin.setAttribute('aria-pressed', this.isPinned ? 'true' : 'false');
            this.btnPin.textContent = this.isPinned ? 'Pinned' : 'Pin';
            this.btnPin.title = this.isPinned
                ? 'Tome Pinned Open (Click to unpin and allow auto-minimizing)'
                : 'Pin Tome Open (Prevent auto-minimizing or closing during gameplay)';
        }
    }

    togglePin(forceState = null) {
        this.isPinned = typeof forceState === 'boolean' ? forceState : !this.isPinned;
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('angband3d_chronicle_pinned', this.isPinned ? '1' : '0');
            }
        } catch (_) {}
        if (this.isPinned) {
            this._openedTransiently = false;
            if (this.windowEl && this.windowEl.classList.contains('minimized')) {
                this.windowEl.classList.remove('minimized');
                if (this.btnExpand) { this.btnExpand.textContent = '−'; this.btnExpand.title = 'Minimize / Shade Tome'; }
            }
        }
        this.updatePinUI();
        return this.isPinned;
    }

    dismissEntityPopover() {
        this.inspectedEntity = null;
        if (!this.inspectPopover) return;
        this.inspectPopover.style.display = '';
        this.inspectPopover.classList.add('hidden');
        try {
            if (typeof this.inspectPopover.hidePopover === 'function' && this.inspectPopover.matches(':popover-open')) {
                this.inspectPopover.hidePopover();
            }
        } catch (_) {}
    }

    _speakMentorCounsel(text, mentorName, mentorProfile) {
        if (!this.audio) return null;
        this._isInteractiveVoiceActive = true;
        this._isInteractiveCounselSpeaking = true;
        this._counselToken = (this._counselToken || 0) + 1;
        const tok = this._counselToken;
        const opts = { ...(mentorProfile || {}), engine: this.audio.ttsEngine || 'gemini' };
        return Promise.resolve(this.audio.speakUtterance(text, 'mentor', mentorName, null, opts))
            .finally(() => {
                if (this._counselToken === tok) this._isInteractiveCounselSpeaking = false;
            });
    }

    /**
     * Absolute Gameplay Precedence:
     * Called whenever the player moves, turns, clicks elsewhere in the dungeon, or issues any command.
     * Immediately dismisses the 3D inspection popover, blurs the Tome chat input, clears transient
     * conversation locks, hides transiently-opened Tome windows, and interrupts interactive conversation audio.
     */
    preemptForGameplay(reason = 'gameplay') {
        this.dismissEntityPopover();
        if (this.inputQuery && typeof document !== 'undefined' && document.activeElement === this.inputQuery) {
            try { this.inputQuery.blur(); } catch (_) {}
        }
        if (this.targetedCreature || this.targetedObject) {
            this.clearTargetCreature();
        }
        const forceStop = (reason === 'escape' || reason === 'death' || reason === 'stop');
        if (!this.isPinned && this._openedTransiently && this.visible && (!this._isInteractiveCounselSpeaking || forceStop || reason === 'outside_click')) {
            this.hideWindow();
        }
        if (this._isInteractiveCounselSpeaking && !forceStop) {
            return;
        }
        if (this._isInteractiveVoiceActive || this._isInteractiveCounselSpeaking) {
            this._isInteractiveVoiceActive = false;
            this._isInteractiveCounselSpeaking = false;
            if (this.audio) {
                this.audio.stopSpeaking();
            }
            this.stopStoryPlayback();
            this.onVocalStateChanged('interrupted', { reason: reason || 'gameplay' });
        }
    }

    /**
     * Builds 100% pure core-game monster inspection data (zero Lorekeeper/Chronicle fiction).
     */
    _buildCoreMonsterInspection(entity, depth = 0, realm = 'angband') {
        const name = (entity && (entity.name || entity.race)) ? String(entity.name || entity.race).trim() : 'Creature';
        const lower = name.toLowerCase();
        const g = (entity && entity.glyph) ? String(entity.glyph).charAt(0) : 'm';
        const r = String(realm || 'angband').toLowerCase();

        const stateObj = this.grounder
            ? this.grounder.resolveCreatureState(entity, this.lastSeenMessages)
            : { state: 'awake', canSpeak: false };

        const curHp = typeof entity.hp === 'number' ? entity.hp : (typeof entity.chp === 'number' ? entity.chp : 10);
        const maxHp = typeof entity.hp_max === 'number' ? entity.hp_max : (typeof entity.mhp === 'number' ? entity.mhp : Math.max(1, curHp));
        const hpPct = Math.max(0, Math.min(100, Math.round((curHp / Math.max(1, maxHp)) * 100)));

        const GLYPH_TYPE_MAP = {
            'a': 'Ant / Insectoid', 'b': 'Bat', 'B': 'Bird', 'c': 'Centipede',
            'C': 'Canine / Hound', 'd': 'Young Dragon', 'D': 'Ancient Dragon',
            'e': 'Floating Eye', 'E': 'Elemental / Stalker', 'f': 'Feline',
            'F': 'Dragon Fly / Insect', 'g': 'Golem (Construct)', 'G': 'Ghost (Undead)',
            'h': 'Humanoid', 'H': 'Hybrid Beast', 'i': 'Icky Thing', 'I': 'Insect',
            'j': 'Jelly / Ooze', 'J': 'Snake / Serpent', 'k': 'Kobold',
            'K': 'Killer Beetle', 'l': 'Aquatic Creature', 'L': 'Lich (Undead)',
            'm': 'Mold', 'M': 'Multi-Headed Hydra', 'n': 'Naga', 'N': 'Demon / Nexus',
            'o': 'Orc', 'O': 'Ogre', 'p': 'Human', 'P': 'Giant',
            'q': 'Quadruped Beast', 'Q': 'Quylthulg', 'r': 'Rodent',
            'R': 'Reptile / Amphibian', 's': 'Skeleton (Undead)', 'S': 'Spider / Arachnid',
            't': 'Townsperson', 'T': 'Troll', 'u': 'Minor Demon', 'U': 'Major Demon',
            'v': 'Elemental Vortex', 'V': 'Vampire (Undead)', 'w': 'Worm / Crawler',
            'W': 'Wight / Wraith (Undead)', 'x': 'Xorn / Umber Hulk', 'X': 'Extradimensional',
            'y': 'Yeek', 'Y': 'Yeti / Ape', 'z': 'Zombie / Mummy (Undead)',
            'Z': 'Zephyr Hound', ',': 'Mushroom Patch', '$': 'Creeping Coins'
        };
        const NETHACK_GLYPH_TYPE_MAP = {
            'a': 'Ant / Insectoid', 'b': 'Acidic Blob / Cube', 'c': 'Cockatrice (Petrifying)',
            'd': 'Canine / Hound', 'e': 'Eye / Floating Sphere', 'f': 'Feline',
            'g': 'Gremlin / Gargoyle', 'h': 'Humanoid / Mind Flayer', 'i': 'Imp / Minor Demon',
            'j': 'Jelly / Ooze', 'k': 'Kobold', 'l': 'Leprechaun', 'm': 'Mimic',
            'n': 'Nymph', 'o': 'Orc', 'p': 'Piercer', 'q': 'Quadruped / Leocrotta',
            'r': 'Rodent', 's': 'Arachnid / Scorpion', 't': 'Trapper / Lurker',
            'u': 'Unicorn / Equine', 'v': 'Vortex / Cloud', 'w': 'Worm',
            'x': 'Grid Bug / Xan', 'y': 'Floating Light', 'z': 'Zruty',
            'A': 'Angel / Archon', 'B': 'Bat / Bird', 'C': 'Centaur', 'D': 'Dragon',
            'E': 'Elemental', 'F': 'Fungus / Mold', 'G': 'Gnome (Humanoid)',
            'H': 'Giant / Minotaur', 'J': 'Jabberwock', 'K': 'Keystone Kop',
            'L': 'Lich (Undead)', 'M': 'Mummy (Undead)', 'N': 'Naga', 'O': 'Ogre',
            'P': 'Pudding / Ooze', 'Q': 'Quantum Mechanic', 'R': 'Rust Monster / Disenchanter',
            'S': 'Snake / Serpent', 'T': 'Troll', 'U': 'Umber Hulk',
            'V': 'Vampire (Undead)', 'W': 'Wraith (Undead)', 'X': 'Xorn',
            'Y': 'Owlbear / Ape', 'Z': 'Zombie (Undead)', '@': 'Human / NPC',
            '&': 'Major Demon', ';': 'Sea Monster', ':': 'Lizard / Reptile'
        };
        const mbTax = (typeof window !== 'undefined' && window.MASTER_BESTIARY && typeof window.MASTER_BESTIARY.resolveInspectionTaxonomy === 'function')
            ? window.MASTER_BESTIARY.resolveInspectionTaxonomy(entity, r)
            : null;
        let coreType = (mbTax && mbTax.typeLabel) || (r === 'nethack' ? NETHACK_GLYPH_TYPE_MAP[g] : GLYPH_TYPE_MAP[g]) || GLYPH_TYPE_MAP[g] || 'Dungeon Creature';
        if (!mbTax) {
            if (/grid bug|xan/i.test(lower)) coreType = 'Grid Bug / Insect';
            else if (/gelatinous cube|acid blob|quivering blob/i.test(lower)) coreType = 'Acidic Blob / Cube';
            else if (/rust monster|disenchanter/i.test(lower)) coreType = 'Rust Monster';
            else if (/cockatrice|chickatrice|pyrolisk/i.test(lower)) coreType = 'Cockatrice (Petrifying)';
            else if (/mind flayer/i.test(lower)) coreType = 'Mind Flayer (Illithid)';
            else if (/owlbear/i.test(lower)) coreType = 'Owlbear (Hybrid Beast)';
            else if (/minotaur/i.test(lower)) coreType = 'Minotaur';
            else if (/\bgnome\b/i.test(lower)) coreType = 'Gnome (Humanoid)';
            else if (/little dog|large dog|jackal|dingo|wolf|hound|puppy/i.test(lower)) coreType = 'Canine / Hound';
            else if (/kitten|housecat|jaguar|lynx|panther|tiger|cat\b/i.test(lower)) coreType = 'Feline';
            else if (/snake|viper|cobra|asp|python|boa|mamba|adder|serpent/i.test(lower)) coreType = 'Snake / Serpent';
            else if (/spider|tarantula|scorpion|arachnid|ungoliant|shelob/i.test(lower)) coreType = 'Spider / Arachnid';
            else if (/skeleton|zombie|mummy|lich|wraith|wight|vampire|ghost|spectre|phantom|shade|undead/i.test(lower)) coreType = 'Undead';
            else if (/demon|balrog|fiend|imp|quasit|marilith|pit fiend|juiblex/i.test(lower)) coreType = 'Demon';
            else if (/dragon|drake|wyrm/i.test(lower)) coreType = 'Dragon';
            else if (/towns|citizen|urchin|mercenary|drunk|idiot|beggar|mayor|agent|shopkeeper|villager|peasant|sailor|veteran|tamer|bard|farmer maggot|woodsman|hobo/i.test(lower) && depth === 0) coreType = 'Townsperson';
        }

        const isPet = Boolean(
            entity.isPet || entity.pet || entity.friendly ||
            /\((?:tame|pet|friendly|companion)\)/i.test(name) ||
            (r === 'nethack' && /\b(little dog|large dog|kitten|housecat|pony|warhorse)\b/i.test(lower) && entity.hostile !== true && entity.is_hostile !== true)
        );
        const isTownNpc = coreType === 'Townsperson' || (depth === 0 && r !== 'silq' && curHp >= maxHp && !entity.hostile && !entity.is_hostile && (g === 't' || /towns|citizen|urchin|mercenary|drunk|idiot|beggar|mayor|agent|shopkeeper|villager|peasant|sailor|veteran|tamer|bard|farmer maggot|scrawny cat|scruffy little dog|sparrow|chaffinch|wild rabbit|woodsman|hobo|grip|wolf, farmer|fang, farmer/i.test(lower)));
        const isPeacefulNpc = Boolean(
            !isPet && (
                isTownNpc || entity.peaceful || entity.isPeaceful ||
                entity.hostile === false || entity.is_hostile === false ||
                /\((?:peaceful|unhostile|ally)\)/i.test(name) ||
                /\b(shopkeeper|aligned priest|temple priest|oracle|watchman|watch captain|guard)\b/i.test(lower)
            )
        );
        const isPassiveOrganism = Boolean(
            !isPet && !isPeacefulNpc && (
                g === ',' || (g === 'm' && r !== 'nethack') || (g === 'F' && r === 'nethack') ||
                /\b(mushroom patch|mold|shrieker|violet fungus|lichen|floating eye|quylthulg)\b/i.test(lower)
            )
        );

        const isUndead = /Undead/.test(coreType) || (r === 'nethack' ? ['L', 'M', 'V', 'W', 'Z'].includes(g) : ['s', 'z', 'G', 'W', 'V', 'L'].includes(g));
        const isDemon = /Demon/.test(coreType) || (r === 'nethack' ? ['i', '&'].includes(g) : ['u', 'U'].includes(g));
        const isNaturalAnimal = /Canine|Feline|Bat|Bird|Rodent|Snake|Spider|Ant|Centipede|Quadruped|Beetle|Aquatic|Reptile|Worm|Grid Bug|Cockatrice|Owlbear/.test(coreType);
        const isMindless = /Eye|Golem|Jelly|Ooze|Blob|Mold|Mushroom|Vortex|Quylthulg|Coins|Mimic|Fungus/.test(coreType);

        let alignment = (mbTax && mbTax.alignmentLabel) || 'Evil';
        if (!mbTax) {
            if (isPet) alignment = 'Loyal Companion';
            else if (isTownNpc) alignment = 'Neutral (Town)';
            else if (isPeacefulNpc) alignment = 'Peaceful / Co-Aligned';
            else if (g === 'A' || /angel|archon|seraph|cherub|unicorn|gold dragon|silver dragon|bronze dragon/i.test(lower)) alignment = 'Good';
            else if (isNaturalAnimal || isMindless || /gnome|leprechaun|nymph|rust monster/i.test(lower)) alignment = 'Neutral';
            else if (isUndead || isDemon || ['o', 'O', 'T', 'P', 'k', 'n', 'd', 'D'].includes(g) || /orc|troll|ogre|goblin|kobold|uruk|thief|bandit|brigand|necromancer|warlock|dark elf|easterling|cultist|mind flayer|wizard of yendor/i.test(lower)) {
                alignment = 'Evil';
            } else {
                alignment = 'Neutral';
            }
        }

        const activeStatuses = [];
        if (isPet) activeStatuses.push('Tame Companion');
        else if (isPeacefulNpc) activeStatuses.push('Peaceful');
        if (entity.asleep || stateObj.state === 'sleeping') activeStatuses.push('Asleep');
        if (entity.afraid || stateObj.state === 'fleeing') activeStatuses.push('Afraid / Fleeing');
        if (entity.stunned || stateObj.state === 'stunned') activeStatuses.push('Stunned');
        if (entity.confused || stateObj.state === 'confused') activeStatuses.push('Confused');
        if (entity.poisoned) activeStatuses.push('Poisoned');
        if (entity.slowed) activeStatuses.push('Slowed');
        if (entity.fast || entity.hasted) activeStatuses.push('Fast');
        if (activeStatuses.length === 0) {
            activeStatuses.push(isPassiveOrganism ? 'Passive' : 'Awake');
        }

        let condLabel = 'Uninjured';
        if (activeStatuses.includes('Asleep')) condLabel = 'Asleep';
        else if (hpPct <= 25) condLabel = 'Critically Wounded';
        else if (hpPct <= 60) condLabel = 'Wounded';
        else if (hpPct < 100) condLabel = 'Lightly Wounded';

        let distSuffix = '';
        if (this.currentHero && typeof this.currentHero.x === 'number' && typeof entity.x === 'number') {
            const dist = Math.max(1, Math.round(Math.hypot(entity.x - this.currentHero.x, entity.y - this.currentHero.y)));
            distSuffix = ` • ${dist} tile${dist === 1 ? '' : 's'}`;
        }

        let pillText = 'Hostile';
        let pillClass = 'inspect-popover-pill hostile';
        if (isPet) {
            pillText = 'Companion (Tame)';
            pillClass = 'inspect-popover-pill friendly';
        } else if (isPeacefulNpc) {
            pillText = 'Peaceful';
            pillClass = 'inspect-popover-pill friendly';
        } else if (activeStatuses.includes('Asleep')) {
            pillText = 'Asleep (Unwary)';
            pillClass = 'inspect-popover-pill sleeping';
        } else if (activeStatuses.includes('Afraid / Fleeing')) {
            pillText = 'Afraid';
            pillClass = 'inspect-popover-pill';
        } else if (isPassiveOrganism) {
            pillText = /floating eye/i.test(lower) ? 'Passive (Gaze Hazard)' : 'Passive';
            pillClass = 'inspect-popover-pill';
        } else if (entity.unaware || entity.unwary || stateObj.state === 'unwary') {
            pillText = 'Unwary';
            pillClass = 'inspect-popover-pill sleeping';
        }

        // Core combat telemetry (Protocol v2 real frame.lore first, fallback when unseen)
        const ht = (typeof window !== 'undefined' && window.HudTelemetry) ? window.HudTelemetry : null;
        const loreInfo = (ht && typeof ht.formatMonsterTacticalSummary === 'function') ? ht.formatMonsterTacticalSummary(entity, r) : null;
        const lore = loreInfo ? loreInfo.lore : null;
        const monLvl = typeof entity.race_level === 'number' ? entity.race_level : (typeof entity.level === 'number' ? entity.level : Math.max(1, depth || 1));
        const monAc = (loreInfo && loreInfo.acVal !== undefined) ? loreInfo.acVal : (typeof entity.ac === 'number' ? entity.ac : '—');
        const spdDelta = loreInfo ? loreInfo.spdDelta : (typeof entity.speed === 'number' ? (entity.speed >= 60 ? entity.speed - 110 : entity.speed) : ((isPassiveOrganism && !/floating eye/i.test(lower)) ? -110 : (entity.fast || entity.hasted ? 10 : (entity.slowed ? -10 : 0))));
        const speedLabel = spdDelta <= -100 ? 'Stationary' : (spdDelta > 0 ? `Fast (+${spdDelta})` : (spdDelta < 0 ? `Slow (${spdDelta})` : 'Normal'));
        const estDmg = (loreInfo && loreInfo.blows) ? loreInfo.blows : (entity.dmg !== undefined ? `${entity.dmg} dmg` : 'Unknown');
        const monExp = (isPet || isPeacefulNpc) ? 0 : (typeof entity.exp === 'number' ? entity.exp : (lore && lore.kills !== undefined ? `${lore.kills} slain` : '—'));

        // Known core affinities, resistances & special attack hazards
        const coreAffinities = [];
        if (loreInfo && loreInfo.resists) coreAffinities.push(`Known Resists: ${loreInfo.resists}`);
        if (loreInfo && loreInfo.spellChip) coreAffinities.push(`Spells/Breath: ${loreInfo.spellChip}`);
        if (isPet) {
            coreAffinities.push('Loyal Companion: Fights alongside you and swaps places when bumped • Do not attack!');
        } else if (isPeacefulNpc) {
            coreAffinities.push('Peaceful NPC • Harmless unless provoked; attacking angers guards/deity');
        }
        if (/floating eye/i.test(lower)) {
            coreAffinities.push('Hazard: Gaze paralyzes melee attackers — use ranged attacks, spells, or wands!');
        } else if (/rust monster/i.test(lower)) {
            coreAffinities.push('Hazard: Corrodes metal weapons and iron armor on contact — use magic or wood/silver!');
        } else if (/cockatrice|chickatrice/i.test(lower)) {
            coreAffinities.push('Hazard: Petrifying touch/hiss turns flesh to stone — wear gloves & avoid bare contact!');
        } else if (/mind flayer/i.test(lower)) {
            coreAffinities.push('Hazard: Psionic tentacles drain Intelligence and amnesia in melee!');
        } else if (/gelatinous cube|acid blob/i.test(lower)) {
            coreAffinities.push('Hazard: Acidic engulf corrodes gear • Immune to Electricity & Acid');
        } else if (/grid bug/i.test(lower)) {
            coreAffinities.push('Tactics: Can only move or attack orthogonally (N/S/E/W) — step diagonally to outflank!');
        }

        if (isUndead) {
            coreAffinities.push('Vulnerable: Slay Undead, Slay Evil, Light/Fire');
            coreAffinities.push('Resists: Poison, Cold, Nether, Sleep, Fear');
        } else if (isDemon) {
            coreAffinities.push('Vulnerable: Slay Demon, Slay Evil');
            coreAffinities.push('Resists: Fire, Poison, Confusion, Sleep');
        } else if (g === 'o') {
            coreAffinities.push('Vulnerable: Slay Orc, Slay Evil, Bright Light');
        } else if (g === 'T') {
            coreAffinities.push('Vulnerable: Slay Troll, Slay Evil, Fire/Acid • Regenerates HP');
        } else if (g === 'P' || g === 'O' || (r === 'nethack' && g === 'H')) {
            coreAffinities.push('Vulnerable: Slay Giant, Slay Evil');
        } else if (g === 'D' || (g === 'd' && r !== 'nethack')) {
            coreAffinities.push('Vulnerable: Slay Dragon, Slay Evil');
        } else if (isNaturalAnimal) {
            coreAffinities.push('Vulnerable: Slay Animal');
        }

        if (/white|ice|frost|cold|yeti|snow/i.test(lower)) {
            coreAffinities.push('Affinity: Cold (Resists Cold • Weak to Fire)');
        } else if (/red|fire|flame|lava|hell|magma/i.test(lower)) {
            coreAffinities.push('Affinity: Fire (Resists Fire • Weak to Cold)');
        } else if (/blue|lightning|storm|electric|volt|grid bug/i.test(lower)) {
            coreAffinities.push('Affinity: Lightning (Resists Lightning)');
        } else if (/green|poison|venom|viper|cobra|adder|mamba|acid/i.test(lower)) {
            coreAffinities.push('Affinity: Poison / Acid (Resists Poison)');
        } else if (/black|acid/i.test(lower)) {
            coreAffinities.push('Affinity: Acid (Resists Acid)');
        }

        if (g === 'J' || (g === 'b' && r !== 'nethack') || (g === 'B' && r === 'nethack') || g === 'F') {
            coreAffinities.push('Movement: Erratic');
        } else if (spdDelta <= -100 || entity.speed === 0) {
            coreAffinities.push('Movement: Stationary (0 speed)');
        }
        if (isMindless) {
            coreAffinities.push('Mindless: Immune to Fear, Confusion & Sleep');
        }

        const primarySummary = `Type: ${coreType} • Align: ${alignment} • Status: ${activeStatuses.join(', ')} • Lvl: ${monLvl} • AC: ${monAc} • Speed: ${speedLabel} • Atk: ~${estDmg} • XP: ${monExp}`;
        const detailSummary = coreAffinities.length > 0
            ? coreAffinities.join(' • ')
            : `Core Symbol: '${g}' (${coreType}) • Level ${monLvl} • AC ${monAc} • Speed: ${speedLabel}`;

        return {
            type: 'monster',
            badge: g,
            name,
            pillText,
            pillClass,
            showHp: true,
            hpPct,
            hpText: `HP: ${curHp} / ${maxHp} (${hpPct}%) • ${condLabel} • Lvl ${monLvl} • AC ${monAc}${distSuffix}`,
            prose: primarySummary,
            quote: '',
            tactics: detailSummary,
            chatBtnLabel: 'Chronicle',
            stateObj
        };
    }

    /**
     * Builds 100% pure core-game item inspection data (zero Lorekeeper/Chronicle fiction).
     */
    _buildCoreItemInspection(entity, depth = 0, realm = 'angband') {
        const itemName = (entity && (entity.name || entity.itemName)) ? String(entity.name || entity.itemName).trim() : 'Dungeon Object';
        const g = (entity && entity.glyph) ? String(entity.glyph).charAt(0) : '?';
        const lower = itemName.toLowerCase();
        let mir = (typeof window !== 'undefined' && window.MASTER_ITEM_REGISTRY) || (typeof global !== 'undefined' && global.MASTER_ITEM_REGISTRY) || null;
        if (!mir && typeof require === 'function') {
            try { mir = require('../master-item-registry.js'); } catch (_) {}
        }
        const tax = (mir && typeof mir.resolveItemInspectionTaxonomy === 'function')
            ? mir.resolveItemInspectionTaxonomy(entity, realm)
            : null;
        let coreCategory = tax ? tax.categoryLabel : (g === ')' ? 'Melee Weapon' : 'Dungeon Object');
        const actionsHint = tax ? tax.actionsSummary : '[g] Pick Up • [w] Wield/Equip • [d] Drop • [I] Inspect in Pack';

        // Extract authentic core stats directly from the item name string
        const parsedStats = [];
        const diceMatch = itemName.match(/\((\d+d\d+)\)/i);
        if (diceMatch) parsedStats.push(`Damage: ${diceMatch[1]}`);

        const combatBonusMatch = itemName.match(/\(([+-]\d+)\s*,\s*([+-]\d+)\)/);
        if (combatBonusMatch) {
            parsedStats.push(`Hit/Dam: (${combatBonusMatch[1]}, ${combatBonusMatch[2]})`);
        }

        const acFullMatch = itemName.match(/\[(\d+)\s*,\s*([+-]\d+)\]/);
        const acBaseMatch = !acFullMatch ? itemName.match(/\[(\d+)\]/) : null;
        if (acFullMatch) {
            parsedStats.push(`AC: [${acFullMatch[1]}, ${acFullMatch[2]}]`);
        } else if (acBaseMatch) {
            parsedStats.push(`Base AC: [${acBaseMatch[1]}]`);
        }

        const chargesMatch = itemName.match(/\((\d+)\s*(charges?|turns?)\)/i);
        if (chargesMatch) {
            parsedStats.push(`${chargesMatch[1]} ${chargesMatch[2]}`);
        }

        const qtyMatch = itemName.match(/^(\d+)\s+/);
        if (qtyMatch) {
            parsedStats.push(`Qty: ${qtyMatch[1]}`);
        }

        const inscrMatch = itemName.match(/\{([^}]+)\}/);
        if (inscrMatch) {
            parsedStats.push(`Tag: {${inscrMatch[1]}}`);
        }

        let distSuffix = '';
        let distTiles = null;
        if (this.currentHero && typeof this.currentHero.x === 'number' && typeof entity.x === 'number') {
            distTiles = Math.round(Math.hypot(entity.x - this.currentHero.x, entity.y - this.currentHero.y));
            distSuffix = distTiles === 0 ? ' • Underfoot (0 tiles)' : ` • ${distTiles} tile${distTiles === 1 ? '' : 's'} away`;
        }

        const isIdentifiedArtifact = /^(?:the\s+)?['"]?[A-Z]/.test(itemName) && (/\sof\s[A-Z]/.test(itemName) || /'[A-Za-z]+'/i.test(itemName)) && (combatBonusMatch || acFullMatch);
        const pillText = isIdentifiedArtifact ? 'Known Ego / Artifact' : coreCategory.split(' (')[0];

        const knownProps = [];
        if (/slay\s+([a-z]+)/i.test(itemName)) {
            const m = itemName.match(/slay\s+([a-z]+)/i);
            knownProps.push(`Brand: Slay ${m[1]}`);
        }
        if (/\b(?:of|brand)\s+(?:flame|fire|frost|cold|venom|poison|acid|lightning|elec|westernesse|gondolin|numenor|fëanor|feanor)/i.test(lower)) {
            knownProps.push('Known Elemental / Lineage Brand');
        }
        if (/resist\s+([a-z]+)/i.test(itemName) || /free action|see invisible|regeneration|speed|stealth|telepathy/i.test(lower)) {
            knownProps.push('Grants Intrinsic Resistance / Ability');
        }
        if (/cure\s+(?:light|serious|critical|mortal)|healing|restore|neutralize\s+poison/i.test(lower)) {
            knownProps.push('Effect: Restores HP / Cures Status');
        } else if (/phase\s+door|teleport|word\s+of\s+recall/i.test(lower)) {
            knownProps.push('Effect: Tactical Translocation / Escape');
        } else if (/identify/i.test(lower)) {
            knownProps.push('Effect: Reveals Unknown Item Properties');
        }

        const primarySummary = `Type: ${coreCategory}${parsedStats.length > 0 ? ' • ' + parsedStats.join(' • ') : ''}${distSuffix}`;
        const detailSummary = knownProps.length > 0
            ? `${knownProps.join(' • ')} • Actions: ${actionsHint}`
            : `Core Symbol: '${g}' • Actions: ${actionsHint}`;

        return {
            type: 'item',
            badge: g,
            name: itemName,
            pillText,
            pillClass: 'inspect-popover-pill item',
            showHp: false,
            hpPct: 100,
            hpText: '',
            prose: primarySummary,
            quote: '',
            tactics: detailSummary,
            chatBtnLabel: 'Chronicle'
        };
    }

    /**
     * Opens the non-modal 3D Entity Inspection Popover near the clicked screen coordinates.
     * Strictly guarantees ZERO focus stealing and displays 100% pure core-game telemetry
     * (hitpoints, status, type, alignment, known core stats/affinities).
     * All Lorekeeper/Chronicle fictional narrative is reserved strictly for the Web Chronicle Tome.
     */
    showEntityPopover(type, entity, clientX = null, clientY = null) {
        if (!entity) return null;
        this.inspectedEntity = { type, entity };

        const depth = (this.currentHero && typeof this.currentHero.depth === 'number') ? this.currentHero.depth : 0;
        const realm = this.getActiveRealm();

        let details = null;

        if (type === 'monster') {
            this.targetedObject = null;
            this.targetedCreature = entity;
            details = this._buildCoreMonsterInspection(entity, depth, realm);
        } else if (type === 'feature') {
            this.targetedCreature = null;
            this.targetedObject = null;
            const pl = this.currentHero;
            const dist = (pl && typeof pl.x === 'number' && typeof entity.x === 'number')
                ? Math.max(Math.abs(entity.x - pl.x), Math.abs(entity.y - pl.y))
                : null;
            const distText = dist === 0 ? 'Underfoot' : (dist !== null ? `${dist} tile${dist === 1 ? '' : 's'} away` : 'Dungeon Feature');
            const descMap = {
                store: 'Merchant storefront in Town. Left-click or walk onto the threshold to enter and browse wares.',
                door: 'Closed dungeon doorway. Open to pass, close behind you to hold chokepoints, or bash if jammed.',
                stair: entity.dir === '>' ? 'Stone staircase descending deeper into the dungeon.' : 'Stone staircase ascending toward safety.',
                trap: 'Detected dungeon hazard. Step around or disarm carefully before crossing.',
                altar: 'Sacred dungeon shrine. Pray or inspect offerings according to your realm.',
                fountain: 'Ancient spring. Quaff or dip items with caution.',
                rubble: 'Collapsed stone pile. Tunnel through or alter terrain to clear a path.'
            };
            details = {
                badge: entity.glyph || '?',
                name: entity.name || 'Dungeon Feature',
                pillClass: 'inspect-popover-pill',
                pillText: distText,
                showHp: false,
                hpPct: 100,
                hpText: '',
                prose: descMap[entity.type] || 'Interactive dungeon feature.',
                tactics: '',
                chatBtnLabel: ''
            };
        } else {
            this.targetedCreature = null;
            this.targetedObject = entity;
            details = this._buildCoreItemInspection(entity, depth, realm);
        }

        if (!this.inspectPopover) return details;

        if (this.inspectBadge) this.inspectBadge.textContent = details.badge;
        if (this.inspectName) this.inspectName.textContent = details.name;
        if (this.inspectPill) {
            this.inspectPill.className = details.pillClass;
            this.inspectPill.textContent = details.pillText;
        }
        if (this.inspectHpWrap) {
            this.inspectHpWrap.style.display = details.showHp ? 'flex' : 'none';
        }
        if (this.inspectHpFill) {
            this.inspectHpFill.style.width = `${details.hpPct}%`;
            this.inspectHpFill.style.background = details.hpPct <= 30
                ? 'linear-gradient(90deg, #ef4444, #f87171)'
                : (details.hpPct <= 65 ? 'linear-gradient(90deg, #f59e0b, #fbbf24)' : 'linear-gradient(90deg, #22c55e, #4ade80)');
        }
        if (this.inspectHpText) this.inspectHpText.textContent = details.hpText;
        if (this.inspectProse) this.inspectProse.textContent = details.prose;
        if (this.inspectQuote) {
            this.inspectQuote.textContent = '';
            this.inspectQuote.classList.add('hidden');
        }
        if (this.inspectTactics) {
            this.inspectTactics.textContent = details.tactics;
            if (this.inspectTactics.classList) {
                this.inspectTactics.classList.add('is-expanded');
                this.inspectTactics.classList.remove('hidden');
            }
        }
        const isHengJp = this.getActiveRealm && this.getActiveRealm() === 'hengband' && typeof window !== 'undefined' && (window.__langMode === 'jp' || window.__langMode === 'bilingual');
        const detailBtn = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('inspect-popover-detail-btn')
            : null;
        if (detailBtn) {
            detailBtn.textContent = isHengJp ? '▴ 閉じる' : '▴ Hide Info';
            detailBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (this.inspectTactics && this.inspectTactics.classList) {
                    const expanded = this.inspectTactics.classList.toggle('is-expanded');
                    this.inspectTactics.classList.toggle('hidden', !expanded);
                    detailBtn.textContent = expanded ? (isHengJp ? '▴ 閉じる' : '▴ Hide Info') : (isHengJp ? '▾ 詳細' : '▾ More Info');
                }
            };
        }

        if (this.inspectChatBtn) {
            this.inspectChatBtn.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-chat"/></svg> ${this.escapeHtml(isHengJp ? '年代記' : (details.chatBtnLabel || 'Chronicle'))}`;
            if (this.inspectChatBtn.style) {
                this.inspectChatBtn.style.display = this.isStandalone ? 'none' : '';
            }
            this.inspectChatBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const wasVisible = this.visible;
                this.dismissEntityPopover();
                this._openedTransiently = !wasVisible;
                if (type === 'monster') {
                    this.interactWithCreature(entity, { mode: 'tome', openWindow: true, focusInput: true });
                } else {
                    this.inspectObject(entity, { mode: 'tome', openWindow: true, focusInput: true });
                }
            };
        }

        // # ROOT-CAUSE: Wire #inspect-popover-voice-btn and #inspect-popover-vow-btn in the 3D Entity Inspect Popover and clamp popover coordinates above the bottom HUD bar.
        if (this.inspectVoiceBtn && this.inspectVoiceBtn.style) {
            this.inspectVoiceBtn.style.display = 'inline-flex';
            if (isHengJp) this.inspectVoiceBtn.innerHTML = '<svg class="menu-svg" aria-hidden="true"><use href="#ico-audio"/></svg> 朗読';
            else this.inspectVoiceBtn.innerHTML = '<svg class="menu-svg" aria-hidden="true"><use href="#ico-audio"/></svg> Listen';
            this.inspectVoiceBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (this.audio && details && details.prose) {
                    if (typeof this.audio.unlock === 'function') this.audio.unlock();
                    if (typeof this.audio.speakUtterance === 'function') {
                        this.audio.speakUtterance(details.prose, 'narrator', '', null, { emotion: 'solemn' }).catch(() => {});
                    }
                }
            };
        }

        const parleyBtn = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('inspect-popover-parley-btn')
            : null;
        if (parleyBtn && parleyBtn.style) {
            parleyBtn.style.display = 'none';
        }

        const vowBtn = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('inspect-popover-vow-btn')
            : null;
        if (vowBtn && vowBtn.style) {
            vowBtn.style.display = 'inline-flex';
            if (isHengJp) vowBtn.innerHTML = '<svg class="menu-svg" aria-hidden="true"><use href="#ico-lantern"/></svg> 誓い';
            else vowBtn.innerHTML = '<svg class="menu-svg" aria-hidden="true"><use href="#ico-lantern"/></svg> Vow';
            vowBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.dismissEntityPopover();
                this.showWindow();
                this.requestStoryPrompt();
            };
        }

        this.inspectPopover.classList.toggle('is-feature', type === 'feature');
        if (this.inspectTactics && type === 'feature') {
            this.inspectTactics.classList.add('hidden');
            this.inspectTactics.classList.remove('is-expanded');
        }
        if (detailBtn) detailBtn.style.display = type === 'feature' ? 'none' : '';
        if (typeof window !== 'undefined' && window.EntityMenu && typeof window.EntityMenu.render === 'function') {
            const menuEntity = Object.assign({ type: type === 'feature' ? (entity.type || 'feature') : type }, entity);
            const liveFrame = (window.__app && window.__app.lastFrame) || (this.dungeon && this.dungeon.lastFrame) || null;
            window.EntityMenu.render(menuEntity, realm, liveFrame, { dispatcher: window.__app && window.__app.dispatcher });
        }
        const hoverPill = typeof document !== 'undefined' ? document.getElementById('cursor-action-pill') : null;
        if (hoverPill) hoverPill.classList.add('hidden');
        this.inspectPopover.style.display = 'flex';
        this.inspectPopover.classList.remove('hidden');
        try {
            if (typeof this.inspectPopover.showPopover === 'function' && !this.inspectPopover.matches(':popover-open')) {
                this.inspectPopover.showPopover();
            }
        } catch (_) {}

        if (typeof window !== 'undefined') {
            const vw = window.innerWidth || 1280;
            const vh = window.innerHeight || 720;
            const rect = (this.inspectPopover && typeof this.inspectPopover.getBoundingClientRect === 'function')
                ? this.inspectPopover.getBoundingClientRect()
                : null;
            const popW = (rect && rect.width) ? rect.width : ((this.inspectPopover && this.inspectPopover.offsetWidth) ? this.inspectPopover.offsetWidth : 340);
            const popH = (rect && rect.height) ? rect.height : ((this.inspectPopover && this.inspectPopover.offsetHeight) ? this.inspectPopover.offsetHeight : 240);

            const rawX = (typeof clientX === 'number' && clientX > 0) ? (clientX + 16) : Math.round((vw - popW) * 0.5);
            const rawY = (typeof clientY === 'number' && clientY > 0) ? (clientY - 24) : 90;
            const clampedX = Math.max(12, Math.min(vw - popW - 12, rawX));
            const clampedY = Math.max(52, Math.min(vh - popH - 96, rawY));
            this.inspectPopover.style.left = `${clampedX}px`;
            this.inspectPopover.style.top = `${clampedY}px`;
        }

        return details;
    }

    /**
     * Interacts with a creature clicked in 3D:
     * When options.mode === 'popover', opens the lightweight non-modal popover without stealing focus.
     * Otherwise, greets the player in character, posts the encounter card to the Tome, and only focuses input if explicitly requested.
     */
    async interactWithCreature(monster, options = {}) {
        if (!monster) return;
        options = (options && typeof options === 'object') ? options : {};
        if (options.mode === 'popover') {
            return this.showEntityPopover('monster', monster, options.clientX, options.clientY);
        }

        this.dismissEntityPopover();
        this.targetedObject = null;
        this.targetedCreature = monster;
        monster._interactTurn = (monster._interactTurn || 0) + 1;
        if (this.dungeon && this.dungeon.monsters) {
            for (const ent of this.dungeon.monsters.values()) {
                if (ent.monsterData && ((monster.id !== undefined && ent.monsterData.id === monster.id) || (ent.monsterData.x === monster.x && ent.monsterData.y === monster.y && ent.monsterData.glyph === monster.glyph))) {
                    ent._interactTurn = monster._interactTurn;
                    ent.monsterData._interactTurn = monster._interactTurn;
                }
            }
        }

        // Ensure Chronicle window is visible and unminimized when opening Tome conversation
        if (options.openWindow !== false) {
            this.showWindow();
            if (this.windowEl && this.windowEl.classList.contains('minimized')) {
                this.windowEl.classList.remove('minimized');
                if (this.btnExpand) { this.btnExpand.textContent = '−'; this.btnExpand.title = 'Minimize / Shade Tome'; }
            }
        }

        // # ROOT-CAUSE: interactWithCreature omitted activeRealm in resolveCreatureState/resolveTacticalMonsterInsight, hardcoded 50ft depth badge, and showed hostile Parley/Challenge buttons for tame companions.
        const activeRealm = this.getActiveRealm();
        const monName = (monster && (monster.name || monster.race)) ? String(monster.name || monster.race).trim() : 'Creature';
        const stateObj = this.grounder.resolveCreatureState(monster, this.lastSeenMessages, activeRealm);

        // Show Contextual Creature Target Pill
        if (this.targetPill && this.targetLabel) {
            this.targetPill.classList.remove('hidden');
            if (stateObj.state === 'sleeping') {
                this.targetLabel.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-rest"/></svg> Target: <b>${escapeHtml(monName)}</b> <span style="font-size: 0.8rem; opacity: 0.8;">(Asleep)</span>`;
            } else if (stateObj.isTame) {
                this.targetLabel.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-shield"/></svg> Companion: <b>${escapeHtml(monName)}</b> <span style="font-size: 0.8rem; opacity: 0.8;">(Loyal Ally)</span>`;
            } else if (stateObj.state === 'begging') {
                this.targetLabel.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-chat"/></svg> Target: <b>${escapeHtml(monName)}</b> <span style="font-size: 0.8rem; opacity: 0.8;">(Pleading)</span>`;
            } else if (!stateObj.canSpeak) {
                this.targetLabel.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-search"/></svg> Target: <b>${escapeHtml(monName)}</b> <span style="font-size: 0.8rem; opacity: 0.8;">(Non-vocal)</span>`;
            } else {
                this.targetLabel.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-chat"/></svg> Target: <b>${escapeHtml(monName)}</b>`;
            }
        }
        if (this.inputQuery) {
            if (stateObj.state === 'sleeping') {
                this.inputQuery.placeholder = `${monName} is fast asleep...`;
            } else if (stateObj.isTame) {
                this.inputQuery.placeholder = stateObj.canSpeak ? `Speak with your ally ${monName}...` : `Praise or observe your ${monName}...`;
            } else if (stateObj.state === 'begging') {
                this.inputQuery.placeholder = `Give coin or speak to ${monName}...`;
            } else if (!stateObj.canSpeak) {
                this.inputQuery.placeholder = `Observe ${monName}...`;
            } else {
                this.inputQuery.placeholder = `Talk to ${monName}...`;
            }
            if (options.focusInput === true) {
                try { this.inputQuery.focus(); } catch (_) {}
            }
        }

        // Initial Greeting / Reaction from the creature with full scene prose
        let res = null;
        if (monster._prewarmedEncounter && (!monster.state || monster._prewarmedState === monster.state || !monster._prewarmedState || monster._prewarmedState === stateObj.state)) {
            res = monster._prewarmedEncounter;
        } else if (this.llm && this.llm.isConfigured()) {
            try {
                res = await this.llm.chatWithCreature(monster, '', this.currentHero, this.lastSeenMessages);
            } catch (e) {
                res = null;
            }
        }
        if (!res) {
            res = this.grounder.resolveCreatureEncounter(monster, this.currentHero, this.lastSeenMessages, monster._interactTurn, '', activeRealm, this.getLanguageMode());
        }

        // Render Creature Card in Chronicle
        if (this.listEl && res && (res.prose || res.text)) {
            const card = document.createElement('div');
            card.className = 'chapter-card creature-chat-card';

            const heroRef = this.currentHero || {};
            const hDepth = typeof heroRef.depth === 'number' ? heroRef.depth : 0;
            const locBadge = (this.grounder && typeof this.grounder.formatRealmDepth === 'function')
                ? this.grounder.formatRealmDepth(hDepth, activeRealm, heroRef)
                : (hDepth <= 0 ? 'Town Surface' : `Depth ${hDepth * 50}ft (Lv.${hDepth})`);
            const mCur = typeof monster.hp === 'number' ? monster.hp : 10;
            const mMax = typeof monster.hp_max === 'number' && monster.hp_max > 0 ? monster.hp_max : Math.max(1, mCur);
            const mPct = Math.max(0, Math.min(100, Math.round((mCur / mMax) * 100)));
            const tacNote = (this.grounder && typeof this.grounder.resolveTacticalMonsterInsight === 'function')
                ? this.grounder.resolveTacticalMonsterInsight(monName, activeRealm, monster)
                : '';
            const stateBadgeLabel = stateObj.isTame
                ? `Loyal Companion • ${mPct}% HP`
                : (stateObj.isPeaceful ? `Peaceful • ${mPct}% HP` : `${mPct}% HP • ${stateObj.state || 'awake'}`);
            let bodyHtml = `
                <div class="chronicle-context-ribbon">
                    <span class="chronicle-context-pill"><svg class="menu-svg" aria-hidden="true"><use href="#ico-compass"/></svg> ${escapeHtml(locBadge)}</span>
                    <span class="chronicle-context-pill">${escapeHtml(stateBadgeLabel)}</span>
                    ${heroRef.race || heroRef.class ? `<span class="chronicle-context-pill"><svg class="menu-svg" aria-hidden="true"><use href="#ico-shield"/></svg> ${escapeHtml((heroRef.race || '') + ' ' + (heroRef.class || heroRef.cls || ''))}</span>` : ''}
                </div>
            `;
            if (res.prose) {
                bodyHtml += `<p class="chapter-prose" style="margin-bottom: 6px;">${escapeHtml(res.prose)}</p>`;
            }
            if (res.isDialogue && res.text) {
                bodyHtml += `
                    <div class="chapter-dialogue" style="margin-top: 4px;">
                        <span class="dialogue-speaker">${escapeHtml(monName)}</span>
                        <span>"${escapeHtml(res.text)}"</span>
                    </div>
                `;
            } else if (!res.isDialogue && res.text) {
                bodyHtml += `
                    <div class="chapter-dialogue creature-sound-box" style="margin-top: 4px;">
                        <span class="dialogue-speaker">${escapeHtml(monName)}</span>
                        <span class="dialogue-sound-noise">${escapeHtml(res.text)}</span>
                    </div>
                `;
            }

            const headingLabel = (stateObj.state === 'sleeping')
                ? `Observation: ${escapeHtml(monName)} (Asleep)`
                : (stateObj.isTame
                    ? `Companion: ${escapeHtml(monName)}`
                    : (stateObj.state === 'begging'
                        ? `Alms: ${escapeHtml(monName)}`
                        : (stateObj.isPeaceful ? `Encounter: ${escapeHtml(monName)}` : `Encounter: ${escapeHtml(monName)}`)));

            const actionBtnsHtml = stateObj.isTame
                ? `
                    <button type="button" class="chronicle-enc-btn" data-enc-act="praise" title="Praise and encourage your faithful companion">Praise</button>
                    <button type="button" class="chronicle-enc-btn" data-enc-act="instincts" title="Check companion instincts and BUC scent">Instincts</button>
                    <button type="button" class="chronicle-enc-btn" data-enc-act="study" title="Request Lorekeeper companion care & lore"><svg class="menu-svg" aria-hidden="true"><use href="#ico-codex"/></svg> Companion Lore</button>
                    <button type="button" class="chronicle-enc-btn" data-enc-act="vow" title="Swear a Mythic Vow in the Living Chronicle"><svg class="menu-svg" aria-hidden="true"><use href="#ico-lantern"/></svg> Swear Vow</button>
                `
                : `
                    <button type="button" class="chronicle-enc-btn" data-enc-act="parley" title="${stateObj.canSpeak ? 'Parley or question creature in character' : 'Observe creature behavior and demeanor'}"><svg class="menu-svg" aria-hidden="true"><use href="${stateObj.canSpeak ? '#ico-chat' : '#ico-search'}"/></svg> ${stateObj.canSpeak ? 'Parley' : 'Observe'}</button>
                    <button type="button" class="chronicle-enc-btn" data-enc-act="challenge" title="Issue a martial challenge"><svg class="menu-svg" aria-hidden="true"><use href="#ico-sword"/></svg> Challenge</button>
                    <button type="button" class="chronicle-enc-btn" data-enc-act="study" title="Request deep Lorekeeper tactical study"><svg class="menu-svg" aria-hidden="true"><use href="#ico-codex"/></svg> Tactics</button>
                    <button type="button" class="chronicle-enc-btn" data-enc-act="vow" title="Swear a Mythic Vow in the Living Chronicle"><svg class="menu-svg" aria-hidden="true"><use href="#ico-lantern"/></svg> Swear Vow</button>
                `;

            card.innerHTML = `
                <div class="chapter-header-row">
                    <span class="chapter-heading creature-chat-speaker">${headingLabel}</span>
                    <button class="chapter-replay-btn" title="Listen to narration">▶ Play</button>
                </div>
                ${bodyHtml}
                ${tacNote ? `<p class="chapter-insight" style="margin-top: 6px; font-size: 0.82rem; color: #93c5fd; opacity: 0.95;"><b>Lorekeeper Insight:</b> ${escapeHtml(tacNote)}</p>` : ''}
                <div class="chronicle-encounter-actions">
                    ${actionBtnsHtml}
                </div>
            `;
            if (typeof card.querySelectorAll === 'function') {
                const actBtns = card.querySelectorAll('[data-enc-act]');
                for (const b of actBtns) {
                    b.addEventListener('click', (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        const act = b.getAttribute('data-enc-act');
                        if (act === 'vow') {
                            this.requestStoryPrompt();
                        } else if (act) {
                            this.triggerCreatureParley(monster, act);
                        }
                    });
                }
            }
            const replayBtn = card.querySelector('.chapter-replay-btn');
            if (replayBtn) {
                replayBtn.addEventListener('click', () => {
                    if (this.audio) {
                        this._isInteractiveVoiceActive = true;
                        const cVoiceProfile = this.grounder ? this.grounder.resolveVoiceProfile(monster, this.currentHero, stateObj.state, this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
                        const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, this.currentHero, stateObj.state, this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
                        const speakOpts = { narrator: narrProfile, engine: this.audio.ttsEngine };
                        if (res.isDialogue && res.text) {
                            this.audio.speak(res.prose, { text: res.text, speaker: monName, recommendedVoice: res.recommendedVoice, voiceProfile: cVoiceProfile }, null, null, 0, speakOpts);
                        } else if (res.prose) {
                            this.audio.speakUtterance(res.prose, 'narrator', '', null, narrProfile || { engine: this.audio.ttsEngine });
                        }
                    }
                });
            }
            card.setAttribute('data-non-playlist', 'true');
            this.listEl.appendChild(card);
            this._syncPlaylistDomIndices();
            if (this.scrollEl) this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
        }

        // Voice playback upon encounter: speak aloud for ALL entities with contextual casting
        if (this.audio && !this._isAudioMuted() && res) {
            this._isInteractiveVoiceActive = true;
            const cVoiceProfile = this.grounder ? this.grounder.resolveVoiceProfile(monster, this.currentHero, stateObj.state, this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
            const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, this.currentHero, stateObj.state, this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
            const speakOpts = { narrator: narrProfile, engine: this.audio.ttsEngine };
            if (res.isDialogue && res.text) {
                // Awake vocal creature: speak atmospheric scene prose then creature line in character
                this.audio.speak(res.prose, { text: res.text, speaker: monName, recommendedVoice: res.recommendedVoice, voiceProfile: cVoiceProfile }, null, null, 0, speakOpts);
            } else if (res.prose) {
                // Sleeping or non-vocal creature: Master Chronicler speaks the scene aloud
                this.audio.speakUtterance(res.prose, 'narrator', '', null, narrProfile || { engine: this.audio.ttsEngine });
            }
        }
    }

    /**
     * Inspects a 3D floor item or object clicked from afar:
     * When options.mode === 'popover', opens the lightweight non-modal popover without stealing focus.
     * Otherwise, posts an appraisal card to Chronicle and only focuses input if explicitly requested.
     */
    async inspectObject(item, options = {}) {
        if (!item) return;
        options = (options && typeof options === 'object') ? options : {};
        if (options.mode === 'popover') {
            return this.showEntityPopover('item', item, options.clientX, options.clientY);
        }

        this.dismissEntityPopover();
        this.targetedCreature = null;
        this.targetedObject = item;

        // Ensure Chronicle window is visible and unminimized when opening Tome appraisal
        if (options.openWindow !== false) {
            this.showWindow();
            if (this.windowEl && this.windowEl.classList.contains('minimized')) {
                this.windowEl.classList.remove('minimized');
                if (this.btnExpand) { this.btnExpand.textContent = '−'; this.btnExpand.title = 'Minimize / Shade Tome'; }
            }
        }

        const itemName = item.name || 'Unknown Artifact';
        const depth = (this.currentHero && typeof this.currentHero.depth === 'number') ? this.currentHero.depth : 0;
        const realm = this.getActiveRealm();

        // Show Contextual Object Target Pill
        if (this.targetPill && this.targetLabel) {
            this.targetPill.classList.remove('hidden');
            this.targetLabel.innerHTML = `<svg class="menu-svg" aria-hidden="true"><use href="#ico-search"/></svg> Target: <b>${escapeHtml(itemName)}</b> <span style="font-size: 0.8rem; opacity: 0.8;">(Appraising)</span>`;
        }
        if (this.inputQuery) {
            this.inputQuery.placeholder = `Ask ${this.getLorekeeperName()} about ${itemName}...`;
            if (options.focusInput === true) {
                try { this.inputQuery.focus(); } catch (_) {}
            }
        }

        // Generate Lorekeeper Appraisal
        const appraisal = (this.grounder && typeof this.grounder.resolveObjectInspection === 'function')
            ? this.grounder.resolveObjectInspection(item, this.currentHero, depth, realm)
            : {
                title: `Appraisal: ${itemName}`,
                prose: `Glancing across the flagstones, the adventurer studies ${itemName} resting in the gloom.`,
                dialogue: `Take care, traveler. Even the humble trinkets in these deeps may hold strange power.`,
                lore: 'An artifact of the dungeon.',
                appraisal: 'Utility unknown.'
            };

        // Render Appraisal Card in Chronicle
        if (this.listEl && appraisal) {
            const card = document.createElement('div');
            card.className = 'chapter-card object-appraisal-card';

            const mentorName = this.getLorekeeperName();
            const mentorTitle = this.getLorekeeperTitle();

            card.innerHTML = `
                <div class="chapter-header-row">
                    <span class="chapter-heading object-chat-speaker"><svg class="menu-svg" aria-hidden="true"><use href="#ico-search"/></svg> ${escapeHtml(appraisal.title)}</span>
                    <button class="chapter-replay-btn" title="Listen to appraisal">▶ Play</button>
                </div>
                <p class="chapter-prose" style="margin-bottom: 6px;">${escapeHtml(appraisal.prose)}</p>
                <div class="chapter-dialogue" style="margin-top: 4px; border-left: 3px solid #60a5fa; padding-left: 8px;">
                    <span class="dialogue-speaker" style="color: #93c5fd; font-weight: 600;">${escapeHtml(mentorName)} (${escapeHtml(mentorTitle)})</span>
                    <span style="font-style: italic;">"${escapeHtml(appraisal.dialogue)}"</span>
                </div>
                ${appraisal.appraisal ? `<p class="chapter-insight" style="margin-top: 6px; font-size: 0.85rem; color: #a7f3d0; opacity: 0.95;"><b>Appraisal Note:</b> ${escapeHtml(appraisal.appraisal)}</p>` : ''}
            `;

            const replayBtn = card.querySelector('.chapter-replay-btn');
            if (replayBtn) {
                replayBtn.addEventListener('click', () => {
                    if (this.audio) {
                        const mentorProfile = this.grounder ? this.grounder.resolveVoiceProfile({ name: mentorName, race: 'Human' }, this.currentHero, 'counsel', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
                        const fullText = `${appraisal.prose}\n\n${mentorName} speaks: "${appraisal.dialogue}"`;
                        this._speakMentorCounsel(fullText, mentorName, mentorProfile);
                    }
                });
            }

            card.setAttribute('data-non-playlist', 'true');
            this.listEl.appendChild(card);
            this._syncPlaylistDomIndices();
            if (this.scrollEl) this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
        }

        // Voiced Audio Playback
        if (this.audio && !this._isAudioMuted() && appraisal) {
            const mentorName = this.getLorekeeperName();
            const mentorProfile = this.grounder ? this.grounder.resolveVoiceProfile({ name: mentorName, race: 'Human' }, this.currentHero, 'counsel', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
            const fullText = `${appraisal.prose}\n\n${mentorName} speaks: "${appraisal.dialogue}"`;
            this._speakMentorCounsel(fullText, mentorName, mentorProfile);
        }
    }

    clearTargetCreature() {
        this.targetedCreature = null;
        this.targetedObject = null;
        if (this.targetPill) this.targetPill.classList.add('hidden');
        if (this.inputQuery) {
            this.inputQuery.placeholder = 'Ask the Lorekeeper about keys, items, or tactics...';
        }
    }

    async submitUserQuery(options = {}) {
        if (!this.inputQuery) return;
        const text = this.inputQuery.value.trim();
        if (!text) return;
        this.inputQuery.value = '';
        this._isInteractiveVoiceActive = true;

        if (this.targetedCreature) {
            // Player talking directly to targeted creature
            const creature = this.targetedCreature;
            creature._interactTurn = (creature._interactTurn || 0) + 1;
            if (this.dungeon && this.dungeon.monsters) {
                for (const ent of this.dungeon.monsters.values()) {
                    if (ent.monsterData && ((creature.id !== undefined && ent.monsterData.id === creature.id) || (ent.monsterData.x === creature.x && ent.monsterData.y === creature.y && ent.monsterData.glyph === creature.glyph))) {
                        ent._interactTurn = creature._interactTurn;
                        ent.monsterData._interactTurn = creature._interactTurn;
                    }
                }
            }

            let reply = null;
            if (this.llm && this.llm.isConfigured()) {
                reply = await this.llm.chatWithCreature(creature, text, this.currentHero, this.lastSeenMessages);
            } else {
                reply = this.grounder.resolveCreatureEncounter(creature, this.currentHero, this.lastSeenMessages, creature._interactTurn, text, this.getActiveRealm(), this.getLanguageMode());
            }

            const creatureName = (creature && (creature.name || creature.race)) ? String(creature.name || creature.race).trim() : 'Creature';
            const userHeroName = (this.currentHero && this.currentHero.name) ? this.currentHero.name : 'The hero';
            const combinedProse = reply && reply.prose
                ? `Addressing ${creatureName}, ${userHeroName} speaks: "${text}". ${reply.prose}`
                : `Addressing ${creatureName}, ${userHeroName} speaks: "${text}".`;

            const cVoiceProfile = this.grounder ? this.grounder.resolveVoiceProfile(creature, this.currentHero, 'dialogue', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
            const narrProfile = this.grounder ? this.grounder.resolveVoiceProfile(null, this.currentHero, 'dialogue', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;

            const entry = {
                title: `Encounter: ${creatureName}`,
                depth: (this.currentHero && typeof this.currentHero.depth === 'number') ? this.currentHero.depth : 0,
                prose: combinedProse,
                dialogue: (reply && reply.text) ? {
                    speaker: creatureName,
                    text: reply.text,
                    isNoise: !reply.isDialogue,
                    creature: creature,
                    recommendedVoice: reply.recommendedVoice,
                    voiceProfile: cVoiceProfile
                } : null,
                timestamp: Date.now()
            };

            if (!this.activeChronicle && this.store) {
                this.startFreshChronicle(this.currentHero || { name: userHeroName, depth: 0 });
            }
            if (this.store && this.activeChronicle) {
                this.store.appendChapter(this.activeChronicle, entry);
            }
            this.renderStoryEntry(entry, true);

            if (this.audio && !this._isAudioMuted()) {
                const speakOpts = { narrator: narrProfile, engine: this.audio.ttsEngine };
                if (entry.dialogue) {
                    this.audio.speak(entry.prose, entry.dialogue, null, null, 0, speakOpts);
                } else {
                    this.audio.speakUtterance(entry.prose, 'narrator', '', null, narrProfile || { engine: this.audio.ttsEngine });
                }

                if (this.listEl) {
                    document.querySelectorAll('.narrating-active').forEach(el => el.classList.remove('narrating-active'));
                    const chNum = entry.chapter_num;
                    const pIdx = (entry.pIndex !== undefined) ? entry.pIndex : 0;
                    const activeEl = document.getElementById(`chronicle-beat-${chNum}-${pIdx}`) || document.querySelector(`[data-chapter-num="${chNum}"]`);
                    if (activeEl) {
                        activeEl.classList.add('narrating-active');
                        if (this.scrollEl) {
                            activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    }
                }
            }
        } else if (this.targetedObject) {
            // Player asking Lorekeeper specifically about the targeted floor object
            const item = this.targetedObject;
            const depth = (this.currentHero && typeof this.currentHero.depth === 'number') ? this.currentHero.depth : 0;
            const realm = this.getActiveRealm();
            let reply = '';
            try {
                if (this.llm && this.llm.isConfigured() && typeof this.llm.chatWithObject === 'function') {
                    reply = await this.llm.chatWithObject(item, text, this.currentHero, depth);
                } else if (this.grounder && typeof this.grounder.answerObjectQuery === 'function') {
                    reply = this.grounder.answerObjectQuery(item, text, this.currentHero, depth, realm);
                }
            } catch (err) {
                console.warn('[ChronicleManager] Object query error, falling back:', err);
                if (this.grounder && typeof this.grounder.answerObjectQuery === 'function') {
                    reply = this.grounder.answerObjectQuery(item, text, this.currentHero, depth, realm);
                }
            }

            if (reply && typeof reply === 'object') {
                reply = reply.appraisal || reply.text || reply.prose || '';
            }
            if (!reply) {
                reply = `The Lorekeeper ponders ${item.name || 'the relic'}, yet its deepest purpose remains veiled in dungeon dust.`;
            }

            this.weaveObjectCounsel(item, text, String(reply), this.currentHero);
        } else {
            // Player asking Lorekeeper for survival / mechanics counsel
            const realm = this.getActiveRealm();
            let answer = '';
            try {
                if (!(options && options.instantChip) && this.llm && this.llm.isConfigured()) {
                    answer = await this.llm.consultLorekeeper(text, this.currentHero);
                } else {
                    answer = this.grounder.answerSurvivalQuery(text, this.currentHero, realm);
                }
            } catch (err) {
                console.warn('[ChronicleManager] Lorekeeper consult error, falling back:', err);
                answer = this.grounder.answerSurvivalQuery(text, this.currentHero, realm);
            }

            if (!answer) {
                answer = "The lore on this matter is shrouded in the mists of time, yet vigilance and steady courage will keep you whole.";
            }

            // Weave Lorekeeper counsel seamlessly and non-repetitively into the permanent saga!
            this.weaveLorekeeperCounsel(text, answer, this.currentHero);
        }
    }

    weaveLorekeeperCounsel(queryText, answer, player) {
        const q = (queryText || '').toLowerCase();
        // Determine topic for evocative narrative header
        let topic = 'the ways of survival';
        if (q.includes('potion') || q.includes('heal') || q.includes('quaff') || q.includes('cure')) topic = 'healing draughts and vials';
        else if (q.includes('rest') || q.includes('sleep') || q.includes('mana')) topic = 'safe rest and recovery';
        else if (q.includes('spell') || q.includes('magic') || q.includes('cast')) topic = 'the arcane incantations';
        else if (q.includes('terminal') || q.includes('crt') || q.includes('ascii')) topic = 'the ancient runic terminal of 1990';
        else if (q.includes('food') || q.includes('starve') || q.includes('eat')) topic = 'iron rations and sustenance';
        else if (q.includes('light') || q.includes('torch') || q.includes('lantern')) topic = 'torches and illumination';
        else if (q.includes('speed') || q.includes('fast') || q.includes('haste')) topic = 'the virtue of swiftness';
        else if (q.includes('shop') || q.includes('store') || q.includes('town')) topic = 'the shops of the frontier town';
        else if (q.includes('escape') || q.includes('phase door') || q.includes('teleport')) topic = 'tactical retreat and phase doors';
        else if (q.includes('weapon') || q.includes('armor') || q.includes('wield')) topic = 'arms, armor, and burdens';
        else if (q.includes('beggar') || q.includes('crime') || q.includes('innocent')) topic = 'the streets and beggars of town';
        else if (q.includes('corridor') || q.includes('funnel') || q.includes('choke')) topic = 'corridor funnels and doorways';
        else if (q.includes('bow') || q.includes('arrow') || q.includes('missile')) topic = 'bows, slings, and archery';
        else if (q.includes('trap') || q.includes('disarm') || q.includes('search')) topic = 'hidden traps and subterranean snares';
        else if (q.includes('drain') || q.includes('stat') || q.includes('wight')) topic = 'dark drains of mortal vigor';
        else if (q.includes('feeling') || q.includes('level') || q.includes('danger')) topic = 'the foreboding sense of the deeps';
        else if (q.includes('pray') || q.includes('altar') || q.includes('god') || q.includes('piety')) topic = 'divine altars and piety';
        else if (q.includes('tab') || q.includes('explore') || q.includes('combat')) topic = 'tactical dungeon combat';
        else if (q.includes('enchant') || q.includes('stave') || q.includes('staff')) topic = 'scrolls of enchantment';
        else if (q.includes('song') || q.includes('keen') || q.includes('grace')) topic = 'First-Age songs and grace';
        else if (q.includes('trump') || q.includes('chaos') || q.includes('recall')) topic = 'Chaos realms and recall';
        else if (q.includes('forge') || q.includes('mutator') || q.includes('avatar') || q.includes('win')) topic = 'the Grand Architect Blueprint';

        this.lorekeeperQueryCount = (this.lorekeeperQueryCount || 0) + 1;

        const mentorName = this.getLorekeeperName();
        const mentorProfile = this.grounder ? this.grounder.resolveVoiceProfile({ name: mentorName, race: 'Human' }, player, 'counsel', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
        if (mentorProfile) {
            mentorProfile.geminiTag = mentorProfile.geminiTag || '[solemnly, with wise gravitas]';
            mentorProfile.directorNote = mentorProfile.directorNote || 'An ancient scholar and lorekeeper offering survival counsel';
        }

        const entry = {
            title: `Counsel of ${mentorName}: ${topic}`,
            depth: (player && typeof player.depth === 'number') ? player.depth : 0,
            prose: answer,
            dialogue: null,
            insight: answer,
            isLorekeeper: true,
            timestamp: Date.now()
        };

        // Append to active chronicle so it becomes part of the permanent saga
        if (!this.activeChronicle || !this.activeChronicle.chapters || this.activeChronicle.chapters.length === 0) {
            this.store.appendChapter(this.activeChronicle, entry);
            entry.pIndex = 0;
            this.renderChapterCard(entry, true);
        } else {
            this.store.appendParagraph(this.activeChronicle, entry);
            const currentChapter = this.activeChronicle.chapters[this.activeChronicle.chapters.length - 1];
            entry.chapter_num = currentChapter.chapter_num;
            entry.pIndex = currentChapter.paragraphs ? currentChapter.paragraphs.length - 1 : 0;
            this.renderFlowingParagraph(entry, true);
        }

        // Voice counsel via dedicated mentor channel (color character voice where appropriate)
        if (this.audio && this.audio.enabled) {
            this._speakMentorCounsel(entry.prose, mentorName, mentorProfile);

            this._highlightActiveCard(entry);
        }
    }

    weaveObjectCounsel(item, queryText, answer, player) {
        const itemName = (item && item.name) ? item.name : 'the relic';
        const mentorName = this.getLorekeeperName();
        const depth = (player && typeof player.depth === 'number') ? player.depth : 0;

        const prose = answer;

        const mentorProfile = this.grounder ? this.grounder.resolveVoiceProfile({ name: mentorName, race: 'Human' }, player, 'counsel', this.tradition, false, this.getActiveRealm(), this.getLanguageMode()) : null;
        if (mentorProfile) {
            mentorProfile.geminiTag = mentorProfile.geminiTag || '[reverently, examining an ancient relic]';
            mentorProfile.directorNote = mentorProfile.directorNote || 'An ancient scholar appraising a dungeon artifact';
        }

        const entry = {
            title: `Appraisal: ${itemName}`,
            depth: depth,
            prose: prose,
            dialogue: null,
            insight: answer,
            isLorekeeper: true,
            timestamp: Date.now()
        };

        if (!this.activeChronicle || !this.activeChronicle.chapters || this.activeChronicle.chapters.length === 0) {
            this.store.appendChapter(this.activeChronicle, entry);
            entry.pIndex = 0;
            this.renderChapterCard(entry, true);
        } else {
            this.store.appendParagraph(this.activeChronicle, entry);
            const currentChapter = this.activeChronicle.chapters[this.activeChronicle.chapters.length - 1];
            entry.chapter_num = currentChapter.chapter_num;
            entry.pIndex = currentChapter.paragraphs ? currentChapter.paragraphs.length - 1 : 0;
            this.renderFlowingParagraph(entry, true);
        }

        if (this.audio && this.audio.enabled && !this._isAudioMuted()) {
            this._speakMentorCounsel(entry.prose, mentorName, mentorProfile);
            this._highlightActiveCard(entry);
        }
    }

    toggleMicrophone() {
        if (!this.audio || !this.btnMic) return;

        if (this.audio.isListeningMic) {
            this.audio.stopMicrophone();
            this.btnMic.classList.remove('listening');
        } else {
            this.btnMic.classList.add('listening');
            const started = this.audio.startMicrophone(
                (interim) => {
                    if (this.inputQuery) this.inputQuery.value = interim;
                },
                (finalText) => {
                    this.btnMic.classList.remove('listening');
                    if (this.inputQuery) this.inputQuery.value = finalText;
                    this.submitUserQuery();
                },
                (error) => {
                    this.btnMic.classList.remove('listening');
                    console.warn('[ChronicleManager] Mic error:', error);
                }
            );

            if (!started) {
                this.btnMic.classList.remove('listening');
            }
        }
    }

    // --- Export / Import Handlers ---

    exportChronicle(format = 'json') {
        if (!this.activeChronicle) return;
        const filename = `${(this.activeChronicle.title || 'chronicle').toLowerCase().replace(/\s+/g, '_')}_${Date.now()}`;

        let content = '';
        let mime = 'application/json';
        let ext = 'json';

        if (format === 'html') {
            content = this.store.exportAsStandaloneHtml(this.activeChronicle);
            mime = 'text/html';
            ext = 'html';
        } else {
            content = this.store.exportAsJson(this.activeChronicle);
        }

        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${filename}.${ext}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    handleFileImport(event) {
        const file = event.target.files && event.target.files[0];
        if (!file || file.size > 5 * 1024 * 1024) { if (file) alert('Chronicle file exceeds 5 MB limit.'); return; }

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const rawImported = JSON.parse(e.target.result);
                const imported = (this.store && typeof this.store.constructor.sanitizeImportedJson === 'function')
                    ? this.store.constructor.sanitizeImportedJson(rawImported) : rawImported;
                if (!imported || typeof imported !== 'object' || !Array.isArray(imported.chapters) || imported.chapters.length > 500) {
                    alert('Invalid chronicle file format.');
                    return;
                }

                // Mark explicitly as manually imported so it resumes across reloads
                imported.isManuallyImported = true;

                // Compatibility & "The Torch Passes" Check
                const compat = this.store.checkCompatibility(imported, this.currentHero);
                if (compat.isNewHero) {
                    const prevName = compat.previousProtagonist ? compat.previousProtagonist.name : 'The Fallen';
                    const newName = compat.newProtagonist.name;
                    const bridgeProse = `Kicking aside the ancient ash at ${compat.newProtagonist.depth * 50}ft, ${newName} discovers a waterlogged, leather-bound grimoire—the final journal of ${prevName}. Reading of battles fought and horrors endured, ${newName} grips their steel firmly. A new hand now turns the blank pages of this legend.`;
                    
                    this.store.passTorch(imported, compat.newProtagonist, bridgeProse);
                }

                this.activeChronicle = imported;
                this.store.saveActive(this.activeChronicle);
                if (this.currentHero) {
                    this.currentCharacterSignature = `${this.currentHero.name || 'Hero'}_${this.currentHero.race || ''}_${this.currentHero.class || ''}`;
                }
                this.characterDied = false;
                this.renderAllChapters();
                alert(`Successfully loaded: "${this.activeChronicle.title}" (${this.activeChronicle.chapters.length} chapters)`);
            } catch (err) {
                alert('Failed to parse chronicle file: ' + err.message);
            }
        };
        reader.readAsText(file);
        event.target.value = ''; // Reset input
    }

    // --- Settings Modal ---

    setActiveRealm(realmKey) {
        const rk = String(realmKey || 'angband').toLowerCase();
        if (this.audio && typeof this.audio.setRealm === 'function') this.audio.setRealm(rk);
        if (this.grounder && typeof this.grounder.getTraditionForRealm === 'function') {
            this.tradition = this.grounder.getTraditionForRealm(rk);
            if (this.audio && typeof this.audio.setTradition === 'function') this.audio.setTradition(this.tradition);
        }
        this._lastRenderedChapterSig = '';
        this._lastChronicleFrameSig = null;
        if (typeof this.updateTraditionBadge === 'function') this.updateTraditionBadge();
    }

    getDeathRequiemSummary() {
        const chapters = (this.activeChronicle && Array.isArray(this.activeChronicle.chapters)) ? this.activeChronicle.chapters : [];
        for (let i = chapters.length - 1; i >= 0; i--) {
            const c = chapters[i];
            if (!c) continue;
            if (c.isDeath || c.type === 'HERO_DEATH' || (c.title && /epitaph|requiem|墓碑銘/i.test(c.title))) {
                const p0 = (Array.isArray(c.paragraphs) && c.paragraphs[0]) || c;
                return { title: c.title || 'Final Requiem', prose: p0.prose || '', insight: p0.insight || '' };
            }
        }
        if (chapters.length > 0) {
            const last = chapters[chapters.length - 1];
            const p0 = (Array.isArray(last.paragraphs) && last.paragraphs[0]) || last;
            return { title: last.title || 'Final Entry', prose: p0.prose || '', insight: p0.insight || '' };
        }
        return null;
    }

    exportCurrentStoryHtml() {
        if (!this.activeChronicle || !this.store || typeof this.store.constructor.exportAsStandaloneHtml !== 'function') return false;
        const html = this.store.constructor.exportAsStandaloneHtml(this.activeChronicle);
        const safeName = String(this.activeChronicle.title || 'yasd-chronicle').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 48) || 'yasd-chronicle';
        if (typeof this.downloadFile === 'function') { this.downloadFile(html, safeName, 'html', 'text/html'); return true; }
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `${safeName}.html`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
        return true;
    }

    openSettings() {
        if (!this.settingsModal) return;
        if (this.audio) this.audio.setEngine('gemini');
        if (this.selectSpeed && this.audio) this.selectSpeed.value = String(this.audio.speed || 1.0);

        if (this.sliderReverb && this.audio) {
            const revPct = Math.round((this.audio.reverbWet !== undefined ? this.audio.reverbWet : 0.10) * 100);
            this.sliderReverb.value = revPct;
            if (this.valReverb) this.valReverb.textContent = `${revPct}%`;
        }

        if (this.llm) {
            if (this.selectProvider) this.selectProvider.value = this.llm.provider;
            if (this.inputApiKey) {
                if (this.llm.hasServerKey && !this.llm.apiKey) {
                    this.inputApiKey.value = '';
                    this.inputApiKey.placeholder = '●●●●●●●● (Protected Server Key Active)';
                    if (this.apiKeyStatus) {
                        this.apiKeyStatus.style.color = '#4ade80';
                        this.apiKeyStatus.textContent = '✓ Protected server key active';
                    }
                } else {
                    this.inputApiKey.value = this.llm.apiKey || '';
                    this.inputApiKey.placeholder = 'Paste your API key here...';
                }
            }
            
            let m = this.llm.model;
            if (m && (m.includes('1.5-flash') || m.includes('2.0-flash'))) {
                m = 'gemini-3.8-flash';
                this.llm.saveSettings({ model: m });
            }
            if (this.inputModel) this.inputModel.value = m || '';
            if (this.inputEndpoint) this.inputEndpoint.value = this.llm.endpoint;
            if (this.checkEnforceFree) this.checkEnforceFree.checked = (this.llm.enforceFreeTier !== false);

            // Highlight currently matching chip
            const chips = document.querySelectorAll('.btn-model-chip');
            if (chips) {
                chips.forEach(c => c.classList.toggle('active', c.getAttribute('data-model') === (m || 'gemini-3.8-flash')));
            }

            const grpKey = document.getElementById('group-setting-apikey');
            const grpEndpoint = document.getElementById('group-setting-endpoint');
            if (grpKey) grpKey.style.display = (this.llm.provider === 'offline') ? 'none' : 'block';
            if (grpEndpoint) grpEndpoint.style.display = (this.llm.provider === 'custom') ? 'block' : 'none';
        }
        if (this.testStatus) this.testStatus.textContent = '';
        if (this.apiKeyStatus && (!this.llm || !this.llm.hasServerKey || this.llm.apiKey)) {
            this.apiKeyStatus.textContent = '';
        }
        this.settingsModal.classList.remove('hidden');
    }

    closeSettings() {
        if (!this.settingsModal) return;
        if (this.audio) this.audio.setEngine('gemini');
        if (this.grounder) {
            const realm = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband';
            this.tradition = this.grounder.getTraditionForRealm(realm, this.currentHero?.race || '');
            if (this.audio) this.audio.setTradition(this.tradition);
            this.updateTraditionBadge();
        }
        if (this.selectSpeed && this.audio) {
            this.audio.setSpeed(parseFloat(this.selectSpeed.value) || 1.0);
            this.updateAudioControlsUI();
        }
        if (this.sliderReverb && this.audio) {
            this.audio.setReverbVolume(parseInt(this.sliderReverb.value, 10) / 100);
        }

        if (this.llm) {
            const enteredKey = this.inputApiKey ? this.inputApiKey.value.trim() : '';
            const newKey = enteredKey ? enteredKey : (this.llm.hasServerKey ? '' : this.llm.apiKey);
            this.llm.saveSettings({
                provider: this.selectProvider ? this.selectProvider.value : this.llm.provider,
                apiKey: newKey,
                model: this.inputModel ? this.inputModel.value : this.llm.model,
                endpoint: this.inputEndpoint ? this.inputEndpoint.value : this.llm.endpoint,
                enforceFreeTier: true
            });
        }
        this.settingsModal.classList.add('hidden');
    }
}

if (typeof window !== 'undefined') {
    window.ChronicleManager = ChronicleManager;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChronicleManager;
}
