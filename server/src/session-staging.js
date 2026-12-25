'use strict';

/**
 * session-staging.js — Ephemeral Save Staging, UID Hydration, Mirroring & Quick-Birth Helper
 * Extracted from server.js to keep core relay lean and within LOC budgets.
 */

const fs = require('fs');
const path = require('path');
const {
    FLOOR_SIDECAR_RE,
    stripUnixUidPrefix,
    hasFloorSidecarsForRealm,
    listFloorSidecarsAsync,
    snapshotLivingSaveAsync
} = require('./domain-config');

const STAGED_NATIVE_REALMS = new Set(['angband', 'frogcomposband', 'silq', 'hengband']);

function createSessionStaging({ invalidateSavesCache, isWin = process.platform === 'win32', stagedNativeRealms = STAGED_NATIVE_REALMS } = {}) {
    const invCache = typeof invalidateSavesCache === 'function' ? invalidateSavesCache : () => {};
    const stagedSet = stagedNativeRealms instanceof Set ? stagedNativeRealms : STAGED_NATIVE_REALMS;

    function isActiveSaveStagingEnabled(realm) {
        return stagedSet.has(realm) && Boolean(process.env.K_SERVICE || process.env.STAGE_ACTIVE_SAVES === '1');
    }

    async function copyFileIfPresentAsync(src, dest) {
        try {
            const st = await fs.promises.stat(src);
            if (st.isFile() && st.size > 0) {
                await fs.promises.copyFile(src, dest);
                return true;
            }
        } catch (_) {}
        return false;
    }

    async function hydrateSlotToDirAsync(slotName, sourceDirs, destDir, opts = null) {
        if (!slotName || !destDir || !Array.isArray(sourceDirs)) return;
        await fs.promises.mkdir(destDir, { recursive: true }).catch(() => {});
        const realm = opts && opts.realm ? String(opts.realm).toLowerCase() : '';
        const ensureUidCopy = Boolean(opts && opts.ensureUidCopy && !isWin && (realm === 'frogcomposband' || realm === 'silq'));
        const uidPrefix = ensureUidCopy ? `${typeof process.getuid === 'function' ? process.getuid() : 0}.` : '';
        const resolvedDest = path.resolve(destDir);
        const stem = stripUnixUidPrefix(slotName).replace(/\.sav$/i, '');
        const candidates = Array.from(new Set([slotName, stem, `${stem}.sav`, `0.${stem}`, `0.${stem}.sav`]));

        for (const sDir of sourceDirs) {
            if (!sDir) continue;
            const resolvedSrc = path.resolve(sDir);
            if (resolvedSrc === resolvedDest) continue;
            let matchedFile = null;
            for (const cand of candidates) {
                try {
                    const st = await fs.promises.stat(path.join(resolvedSrc, cand));
                    if (st.isFile() && st.size > 0) {
                        matchedFile = cand;
                        break;
                    }
                } catch (_) {}
            }
            if (!matchedFile) continue;

            const cleanMatchName = stripUnixUidPrefix(matchedFile);
            const destTargets = [cleanMatchName];
            if (ensureUidCopy && !/^\d+\./.test(cleanMatchName)) {
                destTargets.push(`${uidPrefix}${cleanMatchName}`);
            }
            for (const targetName of destTargets) {
                const destSlotPath = path.join(resolvedDest, targetName);
                let shouldCopyMain = true;
                try {
                    const dstStat = await fs.promises.stat(destSlotPath);
                    const srcStat = await fs.promises.stat(path.join(resolvedSrc, matchedFile));
                    if (dstStat.isFile() && dstStat.size > 0 && dstStat.mtimeMs >= srcStat.mtimeMs) {
                        shouldCopyMain = false;
                    }
                } catch (_) {}
                if (shouldCopyMain) {
                    await copyFileIfPresentAsync(path.join(resolvedSrc, matchedFile), destSlotPath);
                }
            }
            const sidecarSrcBase = path.join(resolvedSrc, matchedFile);
            const altSidecarBase = path.join(resolvedSrc, cleanMatchName);
            const sidecarDstBase = path.join(resolvedDest, cleanMatchName);
            const sidecarSuffixes = ['.owner.json', '.realm.json', '.living.sav', '.living.sav.realm.json', '.ironman', '.ryod.json'];
            for (const sfx of sidecarSuffixes) {
                const dstSidecar = sidecarDstBase + sfx;
                try {
                    await fs.promises.access(dstSidecar);
                } catch (_) {
                    const ok = await copyFileIfPresentAsync(sidecarSrcBase + sfx, dstSidecar);
                    if (!ok && altSidecarBase !== sidecarSrcBase) {
                        await copyFileIfPresentAsync(altSidecarBase + sfx, dstSidecar);
                    }
                }
            }
            if (cleanMatchName !== stem) {
                const stemRyodDst = path.join(resolvedDest, `${stem}.ryod.json`);
                try {
                    await fs.promises.access(stemRyodDst);
                } catch (_) {
                    await copyFileIfPresentAsync(path.join(resolvedSrc, `${stem}.ryod.json`), stemRyodDst);
                }
            }
            if (hasFloorSidecarsForRealm(realm)) {
                const floorFiles = await listFloorSidecarsAsync(resolvedSrc, matchedFile);
                for (const f of floorFiles) {
                    const cleanFloor = stripUnixUidPrefix(f);
                    await copyFileIfPresentAsync(path.join(resolvedSrc, f), path.join(resolvedDest, cleanFloor));
                    if (ensureUidCopy) {
                        await copyFileIfPresentAsync(path.join(resolvedSrc, f), path.join(resolvedDest, `${uidPrefix}${cleanFloor}`));
                    }
                }
                const livingFloorFiles = await listFloorSidecarsAsync(resolvedSrc, matchedFile + '.living.sav');
                for (const f of livingFloorFiles) {
                    const cleanFloor = stripUnixUidPrefix(f);
                    await copyFileIfPresentAsync(path.join(resolvedSrc, f), path.join(resolvedDest, cleanFloor));
                }
            }
            break;
        }
    }

    async function ensureRealmSidecarAsync(savePath, realm, isIronman) {
        if (!savePath || !realm) return;
        const sidecarPath = savePath + '.realm.json';
        let existing = {};
        try {
            existing = JSON.parse(await fs.promises.readFile(sidecarPath, 'utf8')) || {};
        } catch (_) {}
        const next = {
            ...existing,
            realm,
            stakes: isIronman ? 'ironman' : (existing.stakes || 'standard')
        };
        await fs.promises.writeFile(sidecarPath, JSON.stringify(next), 'utf8').catch(() => {});
    }

    function mirrorStagedSavesToPersistent(session, opts = null) {
        if (!session || !session.stageDir || !session.persistentSaveDir) return Promise.resolve(false);
        const cleanupStage = Boolean(opts && opts.cleanup);
        const runMirror = async () => {
            try {
                let stageFiles = [];
                try {
                    stageFiles = await fs.promises.readdir(session.stageDir);
                } catch (_) {
                    return false;
                }
                await fs.promises.mkdir(session.persistentSaveDir, { recursive: true }).catch(() => {});
                const slotCandidates = new Set([
                    session.save,
                    session.user,
                    session.engineSavefile ? path.basename(session.engineSavefile) : null
                ].filter(Boolean));

                let mirroredPrimaryPath = null;
                for (const f of stageFiles) {
                    if (!f || f === 'panic' || f.startsWith('.')) continue;
                    const srcFile = path.join(session.stageDir, f);
                    let st = null;
                    try {
                        st = await fs.promises.stat(srcFile);
                    } catch (_) {
                        continue;
                    }
                    if (!st.isFile() || st.size <= 0) continue;
                    const unpref = stripUnixUidPrefix(f);
                    const isFloor = FLOOR_SIDECAR_RE.test(unpref);
                    const isMainSlot = slotCandidates.has(f) || slotCandidates.has(unpref) ||
                        Array.from(slotCandidates).some(s => {
                            const cs = stripUnixUidPrefix(s);
                            return f === `${s}.sav` || f.startsWith(`${s}.`) || unpref === `${cs}.sav` || unpref.startsWith(`${cs}.`);
                        });
                    if (!isFloor && !isMainSlot) continue;
                    const dstFile = path.join(session.persistentSaveDir, unpref);
                    await fs.promises.copyFile(srcFile, dstFile);
                    if (!isFloor && !unpref.endsWith('.json') && !unpref.endsWith('.sav.living') && !unpref.endsWith('.living.sav') && !mirroredPrimaryPath) {
                        mirroredPrimaryPath = dstFile;
                    }
                }

                session.lastMirrorAt = Date.now();
                const canonicalSavePath = mirroredPrimaryPath || session.persistentSavePath || session.savePath;
                if (mirroredPrimaryPath) {
                    await ensureRealmSidecarAsync(canonicalSavePath, session.realm, session.ironman);
                    invCache(session.realm, path.basename(canonicalSavePath));
                    if (!session.isDead && !session.ironman) {
                        await snapshotLivingSaveAsync(canonicalSavePath, { realm: session.realm });
                    }
                }
                return Boolean(mirroredPrimaryPath);
            } catch (err) {
                console.warn(`[StageMirror] Failed to mirror staged save for ${session.sessionId}: ${err.message}`);
                return false;
            } finally {
                if (cleanupStage && session.stageDir) {
                    await fs.promises.rm(session.stageDir, { recursive: true, force: true }).catch(() => {});
                }
            }
        };
        session._mirrorChain = (session._mirrorChain || Promise.resolve()).then(runMirror, runMirror);
        return session._mirrorChain;
    }

    function scheduleStagedMirror(session, delayMs = 2000, force = false) {
        if (!session || !session.stageDir || session.isDead) return;
        if (session.stageMirrorTimer) clearTimeout(session.stageMirrorTimer);
        let effectiveDelay = delayMs;
        if (!force && session.lastMirrorAt) {
            const elapsed = Date.now() - session.lastMirrorAt;
            if (elapsed < 15000) {
                effectiveDelay = Math.max(delayMs, 15000 - elapsed);
            }
        }
        session.stageMirrorTimer = setTimeout(() => {
            session.stageMirrorTimer = null;
            if (!session.isDead) {
                mirrorStagedSavesToPersistent(session);
            }
        }, effectiveDelay);
        if (session.stageMirrorTimer.unref) session.stageMirrorTimer.unref();
    }

    function stepQuickBirth(session, frameLine) {
        if (!session || !session.quickBirthActive) return;
        if (session.isDead || session.phase === 'play') {
            session.quickBirthActive = false;
            return;
        }
        if (!session.child || session.child.killed || session.child.exitCode !== null || !session.child.stdin || !session.child.stdin.writable) {
            session.quickBirthActive = false;
            return;
        }
        session.quickBirthSteps = (session.quickBirthSteps || 0) + 1;
        if (session.quickBirthSteps > 64) {
            session.quickBirthActive = false;
            return;
        }

        let promptText = '';
        let hasMore = false;
        let sig = '';
        if (frameLine && frameLine.startsWith('{"t":"frame"')) {
            try {
                const parsed = JSON.parse(frameLine);
                const ui = parsed.ui || {};
                const rawPrompt = typeof ui.prompt === 'string'
                    ? ui.prompt
                    : ((ui.prompt && typeof ui.prompt.text === 'string') ? ui.prompt.text : '');
                hasMore = Boolean(ui.more || (ui.prompt && ui.prompt.kind === 'more'));
                const rawRows = (parsed.term && (parsed.term.rows || parsed.term.lines)) || [];
                const rowsText = Array.isArray(rawRows)
                    ? rawRows.map(r => (typeof r === 'string' ? r : ((r && r.g) || ''))).join(' ')
                    : '';
                promptText = `${rawPrompt} ${rowsText}`;
                sig = `${ui.context || ''}|${hasMore ? 1 : 0}|${promptText.replace(/\s+/g, ' ').trim().slice(0, 240)}`;
            } catch (_) {}
        }

        if (sig && sig === session.quickBirthLastSig) {
            session.quickBirthSameSigCount = (session.quickBirthSameSigCount || 0) + 1;
        } else {
            session.quickBirthLastSig = sig;
            session.quickBirthSameSigCount = 0;
        }

        let nextCmd = 'key enter';
        const stall = session.quickBirthSameSigCount || 0;
        if (/ESC:終了|ESC:\s*exit/i.test(promptText)) {
            nextCmd = 'key Escape';
        } else if (stall > 0) {
            const mod = stall % 5;
            nextCmd = mod === 1 ? 'key space' : (mod === 2 ? 'key a' : (mod === 3 ? 'key y' : (mod === 4 ? 'key Escape' : 'key enter')));
        } else if (hasMore || /(-more-|-続く-|\(more\)|\[初期化終了\]|\[Press Any Key\]|Hit any key|何かキーを押して)/i.test(promptText)) {
            nextCmd = 'key space';
        } else if (/(\[y\/n\]|\(y\/n\)|よろしいですか|クイック・スタート|前回のキャラ|quick[\s-]*start|previous character)/i.test(promptText)) {
            nextCmd = 'key y';
        }

        setTimeout(() => {
            if (!session.quickBirthActive || session.isDead || session.phase === 'play') return;
            if (session.child && !session.child.killed && session.child.exitCode === null && session.child.stdin && session.child.stdin.writable) {
                try {
                    session.child.stdin.write(nextCmd + '\n');
                } catch (_) {
                    session.quickBirthActive = false;
                }
            }
        }, 8).unref();
    }

    function startQuickBirth(session) {
        if (!session || session.isDead) return;
        if (session.phase === 'play') {
            session.quickBirthActive = false;
            if (session.child && session.child.stdin && session.child.stdin.writable) {
                try { session.child.stdin.write('frame\n'); } catch (_) {}
            }
            return;
        }
        session.quickBirthActive = true;
        session.quickBirthSteps = 0;
        session.quickBirthLastSig = '';
        session.quickBirthSameSigCount = 0;
        if (session.lastFrame && session.lastFrame.startsWith('{"t":"frame"')) {
            stepQuickBirth(session, session.lastFrame);
        }
    }

    function cleanupUnstartedSaveArtifacts(session) {
        if (!session || !session.isNew || session.hasSavedInitialPlay || session.hadSaveBeforeLaunch || !session.savePath) return;
        if (session.phase === 'play') return;
        const base = session.savePath;
        const baseUid = path.join(path.dirname(base), '0.' + path.basename(base));
        const candidates = [
            base, `${base}.sav`, `${base}.owner.json`, `${base}.tok`, `${base}.realm.json`, `${base}.ironman`, `${base}.living.sav`, `${base}.ryod.json`,
            baseUid, `${baseUid}.sav`, `${baseUid}.owner.json`, `${baseUid}.realm.json`
        ];
        for (const p of candidates) {
            fs.promises.unlink(p).catch(() => {});
        }
        invCache(session.realm, session.save);
    }

    return {
        STAGED_NATIVE_REALMS,
        isActiveSaveStagingEnabled,
        copyFileIfPresentAsync,
        hydrateSlotToDirAsync,
        ensureRealmSidecarAsync,
        mirrorStagedSavesToPersistent,
        scheduleStagedMirror,
        stepQuickBirth,
        startQuickBirth,
        cleanupUnstartedSaveArtifacts
    };
}

module.exports = {
    STAGED_NATIVE_REALMS,
    createSessionStaging
};
