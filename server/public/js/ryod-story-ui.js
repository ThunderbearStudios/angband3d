/**
 * ryod-story-ui.js — Theatrical Storytelling & Campaign Codex UI for RYOD 5.0 ("The Living Myth Engine")
 * Provides:
 *   1. Non-blocking Act Chapter Title Cards (`#ryod-chapter-card`)
 *   2. Lore Stele Parchment Reader (`#ryod-lore-reader`)
 *   3. 3-Choice Shrine Dilemma Modal (`#ryod-dilemma-modal`)
 *   4. 3-Tab Campaign Codex (`#ryod-codex-modal`, opened via `[~]`, `Alt+J`, or HUD chips)
 *   5. Illustrated Epilogue Card & Local Hall of Forged Worlds (`#ryod-epilogue-modal`)
 * Contract: Pure UMD module, 100% XSS-safe escaping, digest-gated `onFrame`, 0 bytes in `boot/game`.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.RyodStoryUI = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
    'use strict';

    const HALL_STORAGE_KEY = 'yasd3d_ryod_hall_of_worlds_v1';
    const HALL_MAX_ENTRIES = 20;

    let _lastEventSeq = 0;
    let _lastDilemmaSig = '';
    let _lastCodexSig = '';
    let _epilogueShownRunKey = '';
    let _chapterTimer = null;
    let _loreTimer = null;
    let _activeTab = 'chronicle';
    let _lastFrame = null;
    let _keyBound = false;

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sendGameKey(ch) {
        if (!root) return false;
        const spec = String(ch || '');
        if (!spec) return false;
        if (root.gameInput && typeof root.gameInput.sendKey === 'function') {
            root.gameInput.sendKey(spec);
            return true;
        }
        if (typeof root.sendKey === 'function') {
            root.sendKey(spec);
            return true;
        }
        if (root.wsClient && typeof root.wsClient.send === 'function') {
            root.wsClient.send({ type: 'key', key: spec });
            return true;
        }
        if (root.localBridge && typeof root.localBridge.sendKey === 'function') {
            root.localBridge.sendKey(spec);
            return true;
        }
        return false;
    }

    function triggerStinger(kind) {
        try {
            const sound = (root && (root.soundEngine || (root.audioDirector && root.audioDirector.sound))) || null;
            if (root && root.AudioAcoustics && typeof root.AudioAcoustics.playRyodStoryStinger === 'function') {
                root.AudioAcoustics.playRyodStoryStinger(sound, kind);
            }
        } catch (_) {}
    }

    function getActiveBible() {
        const bp = root && root.__activeRyodBlueprint;
        return (bp && bp.storyBible) || null;
    }

    function loadHallOfWorlds() {
        try {
            if (!root || !root.localStorage) return [];
            const raw = root.localStorage.getItem(HALL_STORAGE_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
        } catch (_) {
            return [];
        }
    }

    function saveHallOfWorldsEntry(entry) {
        if (!entry || typeof entry !== 'object') return loadHallOfWorlds();
        const cur = loadHallOfWorlds();
        const item = {
            id: String(entry.id || `run_${Date.now()}`).slice(0, 64),
            title: String(entry.title || 'Forged Sanctuary').slice(0, 90),
            epitaph: String(entry.epitaph || '').slice(0, 140),
            fateProse: String(entry.fateProse || '').slice(0, 480),
            legacyRank: String(entry.legacyRank || 'DELVER').slice(0, 24),
            winner: Boolean(entry.winner),
            depth: Number(entry.depth) || 1,
            goalDepth: Number(entry.goalDepth) || 10,
            turns: Number(entry.turns) || 0,
            kills: Number(entry.kills) || 0,
            heroName: String(entry.heroName || 'Adventurer').slice(0, 48),
            avatarId: entry.avatarId || null,
            seed: Number(entry.seed) || 0,
            storyModuleId: entry.storyModuleId || null,
            biome: String(entry.biome || 'obsidian').slice(0, 32),
            trueNameInvoked: Boolean(entry.trueNameInvoked),
            ts: Date.now()
        };
        const deduped = [item, ...cur.filter(r => r && r.id !== item.id)].slice(0, HALL_MAX_ENTRIES);
        try {
            if (root && root.localStorage) {
                root.localStorage.setItem(HALL_STORAGE_KEY, JSON.stringify(deduped));
            }
        } catch (_) {}
        return deduped;
    }

    function ensureEl(id, className, role) {
        if (typeof document === 'undefined' || !document.body) return null;
        let el = document.getElementById(id);
        if (!el) {
            el = document.createElement('div');
            el.id = id;
            el.className = className;
            if (role) el.setAttribute('role', role);
            document.body.appendChild(el);
        }
        return el;
    }

    function hideEl(id) {
        if (typeof document === 'undefined') return;
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    }

    function showChapterCard(ev) {
        const el = ensureEl('ryod-chapter-card', 'ryod-chapter-card hidden', 'status');
        if (!el || !ev) return;
        const roman = esc(ev.actRoman || 'I');
        const title = esc(ev.title || 'The Descent');
        const sub = esc(ev.subtitle || '');
        const omen = esc(ev.omen || '');
        el.innerHTML =
            `<div class="ryod-chap-kicker">ACT ${roman}</div>` +
            `<div class="ryod-chap-title">${title}</div>` +
            (sub ? `<div class="ryod-chap-sub">${sub}</div>` : '') +
            (omen ? `<div class="ryod-chap-omen">${omen}</div>` : '');
        el.classList.remove('hidden');
        el.onclick = () => hideEl('ryod-chapter-card');
        clearTimeout(_chapterTimer);
        _chapterTimer = setTimeout(() => hideEl('ryod-chapter-card'), 4600);
        triggerStinger('act_chapter');
    }

    function showLoreReader(ev, unlockedNow) {
        const el = ensureEl('ryod-lore-reader', 'ryod-lore-reader hidden', 'dialog');
        if (!el || !ev) return;
        const rs = (_lastFrame && _lastFrame.ryodStory) || {};
        const count = Number(ev.count || (rs.discoveredTablets && rs.discoveredTablets.length) || 1);
        const trueNameBadge = (unlockedNow || rs.trueNameUnlocked)
            ? `<div class="ryod-lore-truename">🔓 TRUE NAME UNLOCKED: ${esc(rs.nemesisTrueName || 'Hidden Name')} &mdash; Press [N] vs Nemesis!</div>`
            : `<div class="ryod-lore-progress">Lore Tablets: ${Math.min(count, 3)}/3 needed for Nemesis True Name</div>`;
        el.innerHTML =
            `<div class="ryod-lore-card">` +
                `<div class="ryod-lore-head">` +
                    `<span class="ryod-lore-tag">📜 LORE STELE</span>` +
                    `<button type="button" class="ryod-story-close" aria-label="Close">✕</button>` +
                `</div>` +
                `<h3 class="ryod-lore-title">${esc(ev.title || 'Carved Oath')}</h3>` +
                `<p class="ryod-lore-verse">“${esc(ev.text || '')}”</p>` +
                trueNameBadge +
            `</div>`;
        el.classList.remove('hidden');
        const closeBtn = el.querySelector('.ryod-story-close');
        if (closeBtn) closeBtn.onclick = () => hideEl('ryod-lore-reader');
        clearTimeout(_loreTimer);
        _loreTimer = setTimeout(() => hideEl('ryod-lore-reader'), 8200);
        triggerStinger(unlockedNow ? 'true_name' : 'lore_tablet');
    }

    function renderDilemmaModal(dilemma) {
        const el = ensureEl('ryod-dilemma-modal', 'ryod-story-overlay hidden', 'dialog');
        if (!el) return;
        if (!dilemma) {
            el.classList.add('hidden');
            return;
        }
        el.setAttribute('aria-label', String(dilemma.title || 'Shrine Dilemma'));
        const choices = Array.isArray(dilemma.choices) ? dilemma.choices.slice(0, 3) : [];
        el.innerHTML =
            `<div class="ryod-dilemma-card">` +
                `<div class="ryod-dilemma-head">` +
                    `<span>⚖️ DILEMMA SHRINE</span>` +
                    `<button type="button" class="ryod-story-close" data-dilemma-cancel title="Step back [Esc]">✕</button>` +
                `</div>` +
                `<h2 class="ryod-dilemma-title">${esc(dilemma.title)}</h2>` +
                `<p class="ryod-dilemma-vignette">${esc(dilemma.vignette)}</p>` +
                `<div class="ryod-dilemma-choices">` +
                    choices.map((c, idx) =>
                        `<button type="button" class="ryod-dilemma-btn" data-dilemma-choice="${idx + 1}">` +
                            `<span class="ryod-dilemma-key">[${idx + 1}]</span>` +
                            `<span class="ryod-dilemma-body">` +
                                `<strong class="ryod-dilemma-label">${esc(c.label)}</strong>` +
                                `<span class="ryod-dilemma-cost">${esc(c.style || 'Choice')}</span>` +
                            `</span>` +
                        `</button>`
                    ).join('') +
                `</div>` +
                `<div class="ryod-dilemma-foot">Press [1], [2], [3] or [Esc] to defer</div>` +
            `</div>`;
        el.classList.remove('hidden');
        el.querySelectorAll('[data-dilemma-choice]').forEach(btn => {
            btn.onclick = () => {
                const k = btn.getAttribute('data-dilemma-choice');
                el.classList.add('hidden');
                sendGameKey(k);
            };
        });
        const cancelBtn = el.querySelector('[data-dilemma-cancel]');
        if (cancelBtn) {
            cancelBtn.onclick = () => {
                el.classList.add('hidden');
                sendGameKey('Escape');
            };
        }
    }

    function renderCodexBody(rs) {
        const sb = getActiveBible();
        const acts = (sb && Array.isArray(sb.acts) && sb.acts.length) ? sb.acts : [
            { act: 'I', title: 'The Threshold', subtitle: 'The descent begins', omen: 'Seek 3 Lore Steles to learn your Nemesis’s True Name.' },
            { act: 'II', title: 'The Shifting Halls', subtitle: 'First guardian awakens', omen: 'Steel and resolve are tested.' },
            { act: 'III', title: 'The Crucible', subtitle: 'Heart of the delve', omen: 'Choices echo through the stone.' },
            { act: 'IV', title: 'The Inner Vault', subtitle: 'Rivals converge', omen: 'Only truth breaks ancient armor.' },
            { act: 'V', title: 'Sovereign Reckoning', subtitle: 'Face the Overlord', omen: 'Claim victory or burn in legend.' }
        ];
        const curAct = Number(rs.actNumber || 1);
        const nem = (sb && sb.nemesis) || {};
        const tabs = (sb && Array.isArray(sb.loreTablets)) ? sb.loreTablets : [];
        const disc = Array.isArray(rs.discoveredTablets) ? rs.discoveredTablets : [];
        const hints = Array.isArray(rs.revealedHints) ? rs.revealedHints : [];
        const dilemmas = Array.isArray(rs.dilemmasResolved) ? rs.dilemmasResolved : [];
        const tc = (sb && sb.townCast) || {};

        if (_activeTab === 'chronicle') {
            return (
                `<div class="ryod-codex-acts">` +
                    acts.map((a, idx) => {
                        const n = idx + 1;
                        const cls = n === curAct ? 'is-current' : (n < curAct ? 'is-past' : 'is-future');
                        return `<div class="ryod-act-step ${cls}">` +
                            `<div class="ryod-act-badge">ACT ${esc(a.act || n)}</div>` +
                            `<div class="ryod-act-info"><strong>${esc(a.title)}</strong><span>${esc(a.subtitle || a.omen || '')}</span></div>` +
                        `</div>`;
                    }).join('') +
                `</div>` +
                `<div class="ryod-codex-nemesis">` +
                    `<div class="ryod-codex-subhead">Final Nemesis &amp; True Name</div>` +
                    `<p><strong>${esc(nem.name || 'Vault Overlord')}</strong> &mdash; ${esc(nem.title || 'Sovereign of the Deep')}</p>` +
                    `<p class="ryod-codex-note">${esc(nem.lore || 'Slumbering tyrant awaiting your descent.')}</p>` +
                    (rs.trueNameUnlocked
                        ? `<div class="ryod-lore-truename">🔓 True Name Known: <strong>${esc(rs.nemesisTrueName || nem.trueName)}</strong> ` +
                          (rs.trueNameInvoked ? '<span>(Already Invoked)</span>' : `<button type="button" class="ryod-codex-action" data-codex-truename>Invoke [N]</button>`) +
                          `</div>`
                        : `<div class="ryod-lore-progress">Discover ${Math.max(0, 3 - disc.length)} more Lore Steles (discovered ${disc.length}/3) to reveal the True Name.</div>`) +
                `</div>`
            );
        }

        if (_activeTab === 'lore') {
            const tabHtml = tabs.length
                ? tabs.map(t => {
                    const found = disc.includes(t.id);
                    const hinted = !found && hints.includes(t.id);
                    return `<div class="ryod-tablet-row ${found ? 'is-found' : ''}">` +
                        `<div class="ryod-tablet-title">${found ? '📜' : (hinted ? '🔮' : '🔒')} ${esc(found || hinted ? t.title : 'Unrecovered Lore Stele')}</div>` +
                        `<div class="ryod-tablet-body">${esc(found ? t.text : (hinted ? `Seer Hint: ${t.clue || 'Lost deeper below.'}` : 'Explore dungeon rooms to locate glowing Rune Steles.'))}</div>` +
                    `</div>`;
                }).join('')
                : `<p class="ryod-codex-note">Discovered Steles: ${disc.length}/${rs.totalTablets || 6}.</p>`;
            const dilHtml = dilemmas.length
                ? dilemmas.map(d => `<div class="ryod-tablet-row is-found"><div class="ryod-tablet-title">⚖️ ${esc(d.title)}</div><div class="ryod-tablet-body">Chose: ${esc(d.choiceLabel)} (${esc(d.style)})</div></div>`).join('')
                : `<p class="ryod-codex-note">No Shrine Dilemmas resolved yet (watch for violet altars on DL 2, 4, 6).</p>`;
            return `<div class="ryod-codex-subhead">Lore Tablets (${disc.length}/${rs.totalTablets || 6})</div>${tabHtml}` +
                   `<div class="ryod-codex-subhead">Shrine Decisions</div>${dilHtml}`;
        }

        const castEntries = [
            ['elder', 'Elder Chronicler', tc.elder],
            ['smith', 'Anvil-Warden', tc.smith],
            ['seer', 'Lamp-Oracle', tc.seer],
            ['quartermaster', 'Sanctuary Quartermaster', tc.quartermaster]
        ];
        const bp = (root && root.__activeRyodBlueprint) || {};
        return (
            `<div class="ryod-codex-subhead">Sanctuary Town Cast</div>` +
            `<div class="ryod-cast-grid">` +
                castEntries.map(([, defName, c]) =>
                    `<div class="ryod-cast-card"><strong>${esc((c && c.name) || defName)}</strong><span>${esc((c && c.roleTitle) || 'Town Ally')}</span></div>`
                ).join('') +
            `</div>` +
            `<div class="ryod-codex-subhead">Persistent Rival &amp; World</div>` +
            `<div class="ryod-tablet-row"><div class="ryod-tablet-title">⚔️ ${esc(rs.rivalName || 'Corin Nightblade')} (${esc(rs.rivalState || 'unmet')})</div>` +
            `<div class="ryod-tablet-body">Biome: ${esc(bp.biome || 'obsidian')} &bull; Goal Depth: DL ${esc(rs.goalDepth || bp.goalDepth || 10)}</div></div>`
        );
    }

    function openCodex(tab) {
        if (tab) _activeTab = tab;
        const el = ensureEl('ryod-codex-modal', 'ryod-story-overlay hidden', 'dialog');
        if (!el) return null;
        const rs = (_lastFrame && _lastFrame.ryodStory) || {
            title: (root && root.__activeRyodBlueprint && root.__activeRyodBlueprint.title) || 'Forged Sanctuary',
            actNumber: 1, actRoman: 'I', actTitle: 'The Threshold', discoveredTablets: [], totalTablets: 6,
            dilemmasResolved: [], rivalName: 'Corin Nightblade', rivalState: 'unmet'
        };
        el.setAttribute('aria-label', 'RYOD Campaign Codex');
        el.innerHTML =
            `<div class="ryod-codex-card">` +
                `<div class="ryod-codex-head">` +
                    `<div><div class="ryod-chap-kicker">CAMPAIGN CODEX [~]</div><h2 class="ryod-codex-title">${esc(rs.title)}</h2></div>` +
                    `<button type="button" class="ryod-story-close" data-codex-close aria-label="Close Codex">✕</button>` +
                `</div>` +
                `<div class="ryod-codex-tabs" role="tablist">` +
                    `<button type="button" class="ryod-codex-tab ${_activeTab === 'chronicle' ? 'active' : ''}" data-codex-tab="chronicle">Chronicle &amp; Acts</button>` +
                    `<button type="button" class="ryod-codex-tab ${_activeTab === 'lore' ? 'active' : ''}" data-codex-tab="lore">Lore &amp; Decisions</button>` +
                    `<button type="button" class="ryod-codex-tab ${_activeTab === 'cast' ? 'active' : ''}" data-codex-tab="cast">World Cast</button>` +
                `</div>` +
                `<div class="ryod-codex-body">${renderCodexBody(rs)}</div>` +
            `</div>`;
        el.classList.remove('hidden');
        const closeBtn = el.querySelector('[data-codex-close]');
        if (closeBtn) closeBtn.onclick = () => closeCodex();
        el.onclick = (e) => { if (e.target === el) closeCodex(); };
        el.querySelectorAll('[data-codex-tab]').forEach(btn => {
            btn.onclick = () => openCodex(btn.getAttribute('data-codex-tab'));
        });
        const tnBtn = el.querySelector('[data-codex-truename]');
        if (tnBtn) tnBtn.onclick = () => { closeCodex(); sendGameKey('N'); };
        return el;
    }

    function closeCodex() {
        hideEl('ryod-codex-modal');
    }

    function renderEpilogueDOM(data) {
        const el = ensureEl('ryod-epilogue-modal', 'ryod-story-overlay hidden', 'dialog');
        if (!el || !data) return;
        const win = Boolean(data.winner);
        el.setAttribute('aria-label', 'Run Epilogue');
        el.innerHTML =
            `<div class="ryod-epilogue-card ${win ? 'is-victory' : 'is-fallen'}">` +
                `<div class="ryod-codex-head">` +
                    `<div><div class="ryod-chap-kicker">${win ? '👑 CHRONICLE VICTORY' : '☠ CHRONICLE EPILOGUE'}</div>` +
                    `<h2 class="ryod-epilogue-title">${esc(data.title || 'Forged Sanctuary')}</h2></div>` +
                    `<button type="button" class="ryod-story-close" data-epilogue-close aria-label="Close">✕</button>` +
                `</div>` +
                `<div class="ryod-epilogue-rank">LEGACY RANK: <strong>${esc(data.legacyRank || 'DELVER')}</strong></div>` +
                `<div class="ryod-epilogue-epitaph">“${esc(data.epitaph || '')}”</div>` +
                `<p class="ryod-epilogue-prose">${esc(data.fateProse || '')}</p>` +
                `<div class="ryod-epilogue-stats">` +
                    `<span>Hero: ${esc(data.heroName || 'Adventurer')}</span>` +
                    `<span>Depth: DL ${esc(data.depth)}/${esc(data.goalDepth)}</span>` +
                    `<span>Turns: ${esc(data.turns)}</span>` +
                    `<span>Foes Slain: ${esc(data.kills)}</span>` +
                `</div>` +
                `<div class="ryod-epilogue-foot">Recorded in your local Hall of Forged Worlds &bull; <button type="button" class="ryod-codex-action" data-epilogue-close>Continue</button></div>` +
            `</div>`;
        el.classList.remove('hidden');
        el.querySelectorAll('[data-epilogue-close]').forEach(b => { b.onclick = () => hideEl('ryod-epilogue-modal'); });
    }

    async function openEpilogue(frame) {
        const f = frame || _lastFrame || {};
        const p = f.player || {};
        const rs = f.ryodStory || {};
        const bp = (root && root.__activeRyodBlueprint) || {};
        const winner = Boolean(p.winner);
        const payload = {
            title: rs.title || bp.title || 'Forged Sanctuary',
            worldTitle: rs.title || bp.title || 'Forged Sanctuary',
            heroName: p.name || 'Adventurer',
            avatarId: p.avatarId || bp.avatarId || null,
            winner,
            depth: Number(p.depth || 1),
            goalDepth: Number(rs.goalDepth || bp.goalDepth || 10),
            turns: Number(p.turn || p.turns || 0),
            kills: Number((f.ryodSummary && f.ryodSummary.kills) || p.kills || 0),
            dilemmas: rs.dilemmasResolved || [],
            dilemmasResolved: rs.dilemmasResolved || [],
            tabletsCount: Array.isArray(rs.discoveredTablets) ? rs.discoveredTablets.length : 0,
            discoveredTablets: rs.discoveredTablets || [],
            rivalState: rs.rivalState || 'unmet',
            trueNameInvoked: Boolean(rs.trueNameInvoked),
            slainActs: rs.slainActs || [],
            pactHeat: Number(bp.pactHeat || 0),
            cause: f.killedBy || p.death_reason || p.killedBy || '',
            killedBy: f.killedBy || p.death_reason || p.killedBy || ''
        };
        let epilogue = null;
        try {
            if (typeof fetch === 'function') {
                const res = await fetch('/api/ryod/epilogue', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ runData: payload, storyBible: bp.storyBible || null })
                });
                if (res.ok) epilogue = await res.json();
            }
        } catch (_) {}
        const hasProse = epilogue && ((Array.isArray(epilogue.paragraphs) && epilogue.paragraphs.length > 0) || epilogue.fateProse);
        if (!hasProse) {
            if (root && root.RyodStoryBibles && typeof root.RyodStoryBibles.composeDeterministicEpilogue === 'function') {
                epilogue = root.RyodStoryBibles.composeDeterministicEpilogue(payload, bp.storyBible || null);
            } else {
                epilogue = {
                    title: winner ? `${payload.heroName}, Sovereign of ${payload.title}` : `Here Fell ${payload.heroName}`,
                    epitaph: winner ? 'Crowned in triumph.' : `Claimed by ${payload.killedBy || 'the depths'} at DL ${payload.depth}.`,
                    fateProse: `${payload.heroName} braved ${payload.title} across ${payload.turns} turns.`,
                    badge: winner ? 'VICTORY CHRONICLE' : 'FALLEN MYTH'
                };
            }
        }
        const resolvedProse = Array.isArray(epilogue.paragraphs) && epilogue.paragraphs.length
            ? epilogue.paragraphs.join(' ')
            : (epilogue.fateProse || '');
        const combined = {
            ...payload,
            id: `${bp.ryodHash || 'RYOD'}_${payload.turns}_${payload.depth}`,
            seed: bp.seed || 0,
            storyModuleId: bp.storyModuleId || rs.moduleId || null,
            biome: bp.biome || 'obsidian',
            title: epilogue.title || payload.title,
            epitaph: epilogue.epitaph,
            fateProse: resolvedProse,
            legacyRank: epilogue.badge || epilogue.legacyRank || (winner ? 'VICTORY CHRONICLE' : 'FALLEN MYTH')
        };
        saveHallOfWorldsEntry(combined);
        renderEpilogueDOM(combined);
        return combined;
    }

    function bindGlobalKey() {
        if (_keyBound || typeof window === 'undefined') return;
        _keyBound = true;
        window.addEventListener('keydown', (e) => handleKey(e));
    }

    function handleKey(e) {
        if (!e || e.defaultPrevented) return false;
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
        if (typeof document !== 'undefined') {
            const term = document.getElementById('terminal-overlay');
            if (term && !term.classList.contains('hidden')) return false;
        }
        const codexOpen = typeof document !== 'undefined' && (() => {
            const c = document.getElementById('ryod-codex-modal');
            return Boolean(c && !c.classList.contains('hidden'));
        })();
        if (e.key === 'Escape') {
            if (codexOpen) { closeCodex(); e.preventDefault(); return true; }
            hideEl('ryod-lore-reader');
            hideEl('ryod-epilogue-modal');
            return false;
        }
        const isRyod = Boolean(_lastFrame && (String(_lastFrame.realm || '').toLowerCase() === 'ryod' || _lastFrame.ryodStory));
        if (!isRyod) return false;
        if (e.key === '~' || (e.altKey && (e.key === 'j' || e.key === 'J'))) {
            e.preventDefault();
            if (codexOpen) closeCodex(); else openCodex();
            return true;
        }
        return false;
    }

    function onFrame(frame) {
        if (!frame) return;
        const realm = String(frame.realm || (frame.player && frame.player.realm) || '').toLowerCase();
        if (realm !== 'ryod' && !frame.ryodStory) return;
        bindGlobalKey();
        _lastFrame = frame;
        const rs = frame.ryodStory || {};
        if (root) root.__lastRyodStorySummary = rs;

        const ev = rs.pendingStoryEvent;
        if (ev && Number(ev.seq || 0) > _lastEventSeq) {
            _lastEventSeq = Number(ev.seq || 0);
            if (ev.type === 'act_chapter') showChapterCard(ev);
            else if (ev.type === 'lore_tablet') showLoreReader(ev, false);
            else if (ev.type === 'true_name_unlocked') showLoreReader(ev, true);
            else if (ev.type === 'true_name_invoked') triggerStinger('true_name');
            else if (ev.type === 'nemesis_whisper') triggerStinger('nemesis_whisper');
        }

        const dilSig = rs.activeDilemma ? `${rs.activeDilemma.id}:${rs.activeDilemma.x}:${rs.activeDilemma.y}` : '';
        if (dilSig !== _lastDilemmaSig) {
            _lastDilemmaSig = dilSig;
            renderDilemmaModal(rs.activeDilemma || null);
        }

        if (typeof document !== 'undefined') {
            const cm = document.getElementById('ryod-codex-modal');
            if (cm && !cm.classList.contains('hidden')) {
                const cSig = `${rs.actNumber}|${(rs.discoveredTablets || []).length}|${(rs.dilemmasResolved || []).length}|${rs.rivalState}|${rs.trueNameUnlocked}|${rs.trueNameInvoked}`;
                if (cSig !== _lastCodexSig) {
                    _lastCodexSig = cSig;
                    const body = cm.querySelector('.ryod-codex-body');
                    if (body) body.innerHTML = renderCodexBody(rs);
                }
            }
        }

        const p = frame.player || {};
        if (frame.game_over || p.winner || p.dead) {
            const rKey = `${rs.title || 'ryod'}:${p.turn || p.turns || 0}:${p.depth || 0}:${p.winner ? 'W' : 'D'}`;
            if (_epilogueShownRunKey !== rKey) {
                _epilogueShownRunKey = rKey;
                openEpilogue(frame).catch(() => {});
            }
        }
    }

    return {
        HALL_STORAGE_KEY,
        loadHallOfWorlds,
        saveHallOfWorldsEntry,
        openCodex,
        closeCodex,
        openEpilogue,
        onFrame,
        handleKey,
        getLastFrameState: () => _lastFrame
    };
});
