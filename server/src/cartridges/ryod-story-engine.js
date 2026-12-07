'use strict';

const ROM = ['I', 'II', 'III', 'IV', 'V'];
const sbOf = (e) => e && e.spec && e.spec.storyBible;
const actIdx = (e) => {
    const d = (e && e.state && e.state.depth) || 0, gd = Math.max(1, (e && e.spec && e.spec.goalDepth) || 10);
    return d <= 0 ? 0 : Math.min(4, Math.max(0, Math.floor(((d - 1) / gd) * 5)));
};
function S(e) {
    const s = e && e.state;
    if (!s) return null;
    const st = s.storyState && typeof s.storyState === 'object' ? s.storyState : (s.storyState = {});
    for (const k of ['discoveredTablets', 'revealedHints', 'dilemmasResolved', 'whispersHeard']) st[k] ||= [];
    st.smithTemperedActs ||= {}; st.actCardShown ||= {};
    st.rivalState ||= 'unmet'; st.rivalEncounters ||= 0; st.eventSeq ||= 0;
    return st;
}
const emit = (e, type, data) => { const st = S(e); return st ? (st.pendingStoryEvent = { seq: ++st.eventSeq, type, ...data }) : null; };
const slot = (map, rm, mons) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = rm.cx + dx, y = rm.cy + dy, c = x > 1 && y > 1 && map[y] && map[y][x];
        if (c && c.feat === 1 && !(mons || []).some(m => m.x === x && m.y === y)) return { x, y, c };
    }
    return null;
};
const findWep = (p) => p.inventory.find(it => it.equipped === 'weapon' || it.kind === 'weapon');

function spawnTownStoryCast(e, cx, cy) {
    const tc = (sbOf(e) && sbOf(e).townCast) || {};
    return [
        [8001, 'elder', 'Elder Chronicler', 'Chronicler', 't', 14, -3, 1],
        [8002, 'quartermaster', 'Sanctuary Quartermaster', 'Broker', 'p', 11, 10, -3],
        [8003, 'smith', 'Anvil-Warden', 'Smith', 'h', 6, -10, -3],
        [8004, 'seer', 'Lamp-Oracle', 'Oracle', 'n', 13, 4, 2]
    ].map(([id, r, nm, rt, glyph, attr, dx, dy]) => ({
        id, race: (tc[r] && tc[r].name) || nm, glyph, attr, x: cx + dx, y: cy + dy,
        hp: 99, hp_max: 99, ac: 10, dmg: 0, exp: 0, speed: 100,
        lore: (tc[r] && tc[r].roleTitle) || rt, isPet: false, peaceful: true, captive: false, townRole: r
    }));
}

function handleTownNpcTalk(e, m) {
    const role = m && m.townRole;
    if (!e || !role || role === 'quartermaster') return false;
    const s = e.state, p = s.player, st = S(e), sb = sbOf(e), v = s.visitedActs || {};
    const act = [5, 4, 3, 2, 1].find(n => v[n]) || 1, i = act - 1, cfg = (sb && sb.townCast && sb.townCast[role]) || {};
    if (role === 'elder') {
        p.pw = p.pwMax;
        const rx = cfg.avatarReactions && p.avatarId && !st._ea && (st._ea = true, cfg.avatarReactions[p.avatarId]);
        e.addMessage(`${m.race}: "${rx || (cfg.linesByAct && cfg.linesByAct[i]) || e.spec.elderRumor || 'Seek 3 Steles.'}"`, 14);
    } else if (role === 'smith') {
        if (!st.smithTemperedActs[act]) {
            st.smithTemperedActs[act] = true;
            const w = findWep(p), a = !w && p.inventory.find(it => it.equipped && it.ac);
            if (w) w.bonus = (w.bonus || 0) + 1; else if (a) { a.bonus = (a.bonus || 0) + 1; p.ac++; } else { p.hpMax += 6; p.hp += 6; }
            e.addMessage(`${m.race}: "${cfg.temperLine || 'Tempered (+1)!'}"`, 14);
        } else e.addMessage(`${m.race}: "${cfg.greeting || 'Return next Act.'}"`, 11);
    } else if (role === 'seer') {
        const tab = ((sb && sb.loreTablets) || []).find(t => !st.discoveredTablets.includes(t.id) && !st.revealedHints.includes(t.id));
        if (tab && p.gold >= 25) { p.gold -= 25; st.revealedHints.push(tab.id); e.addMessage(`${m.race} (-25g): "${tab.clue || tab.title}"`, 13); }
        else e.addMessage(`${m.race}: "${(cfg.omenByAct && cfg.omenByAct[i]) || 'Shadows shift.'}"`, 13);
    }
    e.advanceTurn();
    return true;
}

function placeFloorStoryLandmarks(e, rooms, depth, FEAT) {
    if (!e || e.realm !== 'ryod' || depth < 1 || !Array.isArray(rooms) || rooms.length < 2) return;
    const st = S(e), sb = sbOf(e), tabs = (sb && sb.loreTablets) || [], ti = (depth - 1) % Math.max(1, tabs.length);
    if (tabs[ti] && !st.discoveredTablets.includes(tabs[ti].id) && depth <= 6) {
        const sp = slot(e.state.map, rooms[1], e.state.monsters);
        if (sp) Object.assign(sp.c, { feat: FEAT.LORE_STELE, glyph: '&', attr: 11, tabletIdx: ti, loreRead: false });
    }
    const dils = (sb && sb.shrineDilemmas) || [], ds = depth === 2 ? 0 : (depth === 4 ? 1 : (depth === 6 || depth === 7 ? 2 : -1));
    if (ds >= 0 && dils[ds] && !st.dilemmasResolved.some(d => d.id === dils[ds].id)) {
        const sp = slot(e.state.map, rooms[Math.min(rooms.length - 1, 2)], e.state.monsters);
        if (sp) Object.assign(sp.c, { feat: FEAT.DILEMMA_SHRINE, glyph: '_', attr: 13, dilemmaIdx: ds, dilemmaUsed: false });
    }
}

function readLoreStele(e, cell) {
    const st = S(e), sb = sbOf(e), tabs = (sb && sb.loreTablets) || [];
    const idx = Number.isFinite(cell && cell.tabletIdx) ? (cell.tabletIdx % Math.max(1, tabs.length)) : ((e.state.depth - 1) % Math.max(1, tabs.length));
    const tab = tabs[idx] || { id: `stele_${e.state.depth}`, title: 'Lore Stele', text: 'Carved oath.', clue: 'Fragment' };
    if (cell) cell.loreRead = true;
    if (!st.discoveredTablets.includes(tab.id)) st.discoveredTablets.push(tab.id);
    st.activeTablet = { id: tab.id, title: tab.title, text: tab.text, clue: tab.clue };
    e.addMessage(`📜 [LORE] ${tab.title}: "${tab.text}"`, 11);
    let ev = 'lore_tablet';
    if (st.discoveredTablets.length >= 3 && !st.trueNameUnlocked) {
        st.trueNameUnlocked = true; ev = 'true_name_unlocked';
        e.addMessage(`🔓 [TRUE NAME] "${(sb && sb.nemesis && sb.nemesis.trueName) || 'Hidden Name'}" ([N] vs Nemesis)`, 14);
    }
    emit(e, ev, { title: tab.title, text: tab.text, clue: tab.clue, count: st.discoveredTablets.length });
    return tab;
}

function openShrineDilemma(e, cell) {
    const s = e.state, st = S(e);
    if (cell && cell.dilemmaUsed) { e.addMessage('Shrine already answered.', 8); return false; }
    const list = (sbOf(e) && sbOf(e).shrineDilemmas) || [], dil = list[Number.isFinite(cell && cell.dilemmaIdx) ? (cell.dilemmaIdx % Math.max(1, list.length)) : 0];
    if (!dil) return false;
    st.activeDilemma = { id: dil.id, title: dil.title, vignette: dil.vignette, choices: dil.choices, x: cell ? cell.x : s.player.x, y: cell ? cell.y : s.player.y };
    s.menuMode = 'dilemma_shrine'; s.pendingPrompt = `${dil.title} — [1/2/3]`;
    emit(e, 'dilemma_open', { id: dil.id, title: dil.title });
    return true;
}

const DILEMMA_FX = {
    power_surge: (e, s, p) => { p.bonusDmg = (p.bonusDmg || 0) + 2; s.pactHeat = (s.pactHeat || 0) + 1; },
    mercy_heal: (e, s, p, st) => {
        p.hp = Math.min(p.hpMax, p.hp + 18);
        const nt = ((sbOf(e) && sbOf(e).loreTablets) || []).find(t => !st.discoveredTablets.includes(t.id));
        if (nt) { st.discoveredTablets.push(nt.id); if (st.discoveredTablets.length >= 3) st.trueNameUnlocked = true; }
    },
    blood_temper: (e, s, p) => { p.hp = Math.max(1, p.hp - 10); const w = findWep(p); if (w) w.bonus = (w.bonus || 0) + 2; else p.bonusDmg = (p.bonusDmg || 0) + 2; },
    steadfast_ward: (e, s, p) => { p.hpMax += 20; p.hp += 20; p.ac++; },
    fortune_wake: (e, s, p) => { p.gold += 40; (s.monsters || []).forEach(m => { m.asleep = false; }); },
    full_restore: (e, s, p) => { p.hp = p.hpMax; p.pw = p.pwMax; p.poisoned = 0; p.blind = 0; },
    avatar_boon: (e, s, p, st, sys) => { p.bonusAc = (p.bonusAc || 0) + 1; p.ac++; if (sys && sys.offerBoonDraft) sys.offerBoonDraft(e, 'Shrine'); }
};

function resolveShrineDilemma(e, ci, ryodSys) {
    const s = e && e.state, p = s && s.player, st = S(e), dil = st && st.activeDilemma, ch = dil && dil.choices && dil.choices[ci];
    if (st) st.activeDilemma = null;
    if (s) { s.menuMode = 'none'; s.pendingPrompt = ''; }
    if (!ch || !p) return false;
    for (const [cx, cy] of [[p.x, p.y], [dil.x, dil.y]]) {
        const cell = cx != null && s.map[cy] && s.map[cy][cx];
        if (cell && cell.feat === 51) cell.dilemmaUsed = true;
    }
    if (!st.dilemmasResolved.some(d => d.id === dil.id)) st.dilemmasResolved.push({ id: dil.id, title: dil.title, choiceLabel: ch.label, style: ch.style || 'choice' });
    const fn = DILEMMA_FX[ch.effectKey]; if (fn) fn(e, s, p, st, ryodSys);
    e.addMessage(`⚖️ [${dil.title}] ${ch.outcomeText}`, 14);
    emit(e, 'dilemma_resolved', { title: dil.title, style: ch.style, outcome: ch.outcomeText });
    e.advanceTurn();
    return true;
}

function invokeNemesisTrueName(e) {
    const s = e && e.state, st = S(e);
    if (!s || !st || !st.trueNameUnlocked) { if (e) e.addMessage('Need 3 Steles first.', 11); return false; }
    if (st.trueNameInvoked) { e.addMessage('Already spoken.', 8); return false; }
    const nem = (s.monsters || []).find(m => m.hp > 0 && m.isNemesis);
    if (!nem) { e.addMessage('Face Nemesis first.', 11); return false; }
    const nc = (sbOf(e) && sbOf(e).nemesis) || {}, dmg = Math.max(15, Math.floor((nem.hp_max || nem.hp) * 0.25));
    st.trueNameInvoked = true; nem.shielded = false; nem.bossTelegraph = false; nem.stunned = Math.max(nem.stunned || 0, 2); nem.hp = Math.max(1, nem.hp - dmg);
    e.addMessage(`🗣️ "${nc.trueName || 'True Name'}"! ${nc.trueNameStaggerLine || nem.race + ' staggers (-' + dmg + ' HP)!'}`, 14);
    emit(e, 'true_name_invoked', { trueName: nc.trueName || '', dmg });
    if (e._pushVfx) e._pushVfx({ type: 'impact', elem: 'light', fx: s.player.x, fy: s.player.y, tx: nem.x, ty: nem.y, dmg });
    return true;
}

const resolvePersistentRivalIdentity = (e) => (sbOf(e) && sbOf(e).rival && sbOf(e).rival.name) || 'Corin Nightblade';

function applyRivalOutcome(e, ci, r) {
    const st = S(e); if (!st) return;
    st.rivalEncounters++; st.rivalState = ci === 0 ? 'traded' : (ci === 1 ? 'allied' : 'hostile');
    emit(e, 'rival_parley', { name: r && r.race, state: st.rivalState });
}

function applyRivalActPayoff(e, rooms, depth) {
    const s = e && e.state, st = S(e);
    if (!s || !st || st.rivalPayoffDone || !Array.isArray(rooms) || !rooms.length) return false;
    if (depth < Math.max(4, Math.round(((e.spec && e.spec.goalDepth) || 10) * 0.7)) || st.rivalState === 'unmet' || st.rivalState === 'slain') return false;
    const rv = (sbOf(e) && sbOf(e).rival) || {}, name = rv.name || 'Corin Nightblade', hos = st.rivalState === 'hostile';
    st.rivalPayoffDone = true;
    const rm = rooms[hos ? rooms.length - 1 : 0], sp = slot(s.map, rm, s.monsters) || { x: rm.cx, y: rm.cy };
    if (st.rivalState === 'allied' || hos) {
        if (!hos && (s.monsters || []).some(m => m.race === name)) return false;
        const hp = (hos ? 60 : 55) + depth * (hos ? 7 : 6);
        s.monsters.push({ id: (hos ? 9655 : 9650) + depth, race: name, glyph: '@', attr: hos ? 12 : 10, x: sp.x, y: sp.y, hp, hp_max: hp, ac: 5, dmg: (hos ? 13 : 12) + depth, exp: hos ? 140 : 0, speed: 120, isPet: !hos, isAlly: !hos, peaceful: !hos, isBoss: hos, isRival: true, lore: rv.title || 'Rival' });
        e.addMessage(hos ? `⚔️ ${rv.act4AmbushTaunt || name + ' ambushes!'}` : `🛡️ ${rv.act4AllyShout || name + ' joins!'}`, hos ? 12 : 14);
        return true;
    }
    if (st.rivalState === 'traded' || st.rivalState === 'spared') {
        s.objects.push({ kind: 'potion', name: 'potion of extra healing', glyph: '!', attr: 4, heal: 45, x: rm.cx, y: rm.cy, count: 1, weight: 10, tval: 71, sval: 35 });
        e.addMessage(`🎒 ${rv.cacheNote || 'Rival supply cache.'}`, 11);
        return true;
    }
    return false;
}

function onActOrBossNarrative(e, kind, data) {
    const st = S(e), sb = sbOf(e); if (!st) return;
    if (kind === 'act_chapter') {
        const n = (data && data.actNumber) || 1;
        if (st.actCardShown[n]) return; st.actCardShown[n] = true;
        const sa = (sb && sb.acts && sb.acts[n - 1]) || null;
        emit(e, 'act_chapter', { actNumber: n, actRoman: (sa && sa.act) || ROM[n - 1], title: (sa && sa.title) || (data && data.title) || `Act ${n}`, subtitle: (sa && sa.subtitle) || (data && data.lens) || '', omen: (sa && sa.omen) || (data && data.banner) || '' });
    } else if (kind === 'guardian_slain') {
        const n = Number(data && data.actNumber) || 0, w = (sb && sb.nemesis && sb.nemesis.whispers) || [], txt = w[Math.max(0, Math.min(w.length - 1, n - 2))];
        if (n >= 2 && n <= 4 && txt && !st.whispersHeard.includes(n)) {
            st.whispersHeard.push(n);
            const spk = (sb && sb.nemesis && sb.nemesis.name) || e.spec.nemesisName || 'Overlord';
            e.addMessage(`🌑 [${spk.toUpperCase()}] "${txt}"`, 13);
            emit(e, 'nemesis_whisper', { actNumber: n, speaker: spk, text: txt });
        }
    }
}

function buildFrameStorySummary(e) {
    const s = e.state, st = S(e), sb = sbOf(e), i = actIdx(e), ca = (sb && sb.acts && sb.acts[i]) || null;
    return {
        moduleId: (sb && sb.moduleId) || e.spec.storyModuleId || null, title: (sb && sb.title) || e.spec.title || 'Forged Realm',
        actNumber: i + 1, actRoman: (ca && ca.act) || ROM[i], actTitle: (ca && ca.title) || `Act ${i + 1}`,
        goalDepth: (e.spec && e.spec.goalDepth) || 10, discoveredTablets: st.discoveredTablets.slice(),
        totalTablets: (sb && sb.loreTablets && sb.loreTablets.length) || 6, revealedHints: st.revealedHints.slice(),
        trueNameUnlocked: Boolean(st.trueNameUnlocked), trueNameInvoked: Boolean(st.trueNameInvoked),
        nemesisTrueName: st.trueNameUnlocked ? ((sb && sb.nemesis && sb.nemesis.trueName) || null) : null,
        rivalName: resolvePersistentRivalIdentity(e), rivalState: st.rivalState, dilemmasResolved: st.dilemmasResolved.slice(),
        slainActs: Object.keys(s.slainActBosses || {}).map(Number), activeDilemma: st.activeDilemma || null,
        activeTablet: st.activeTablet || null, pendingStoryEvent: st.pendingStoryEvent || null
    };
}

module.exports = { ensureStoryState: S, emitStoryEvent: emit, spawnTownStoryCast, handleTownNpcTalk, placeFloorStoryLandmarks, readLoreStele, openShrineDilemma, resolveShrineDilemma, invokeNemesisTrueName, resolvePersistentRivalIdentity, applyRivalOutcome, applyRivalActPayoff, onActOrBossNarrative, buildFrameStorySummary };

