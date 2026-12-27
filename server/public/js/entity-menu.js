/**
 * entity-menu.js — 3D Entity Context Actions Menu
 *
 * WS42 Command & Menu Unification (Card WS42.5C, §6.8 #5, §8, §16.4, §16.5).
 * Generates and dispatches context actions for clicked 3D entities:
 *   - Monsters: Look, Target, Fire at, Throw at, Cast/Song/Power at, Recall
 *   - Floor Items: Walk to, Pick up, Examine
 *   - Features: Open, Close, Disarm, Bash, Tunnel, Alter, Stairs
 *
 * Renders into #entity-context-actions inside #entity-inspect-popover (L51 no focus steal).
 *
 * UMD: browser -> window.EntityMenu; Node -> module.exports.
 */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.EntityMenu = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    let ActionCatalogModule = null;
    if (typeof require === 'function') {
        try { ActionCatalogModule = require('./action-catalog'); } catch (_) {}
    }

    function getCatalog() {
        if (typeof window !== 'undefined' && window.ActionCatalog) return window.ActionCatalog;
        if (ActionCatalogModule) return ActionCatalogModule;
        return null;
    }

    /**
     * Pure function returning context actions for an entity.
     * Testable in Node without DOM.
     * @param {Object} entity
     * @param {string} [realm='angband']
     * @param {Object} [frame]
     * @returns {Array<{ id: string, label: string, key: string|null }>}
     */
    function buildActionsForEntity(entity, realm, frame) {
        if (!entity || typeof entity !== 'object') return [];

        const r = (realm || (frame && frame.realm) || 'angband').toLowerCase();
        const type = String(entity.type || entity.kind || '').toLowerCase();
        const catalog = getCatalog();

        function keyFor(id, fallback) {
            if (catalog && typeof catalog.keyFor === 'function') {
                const k = catalog.keyFor(id, r);
                if (k !== null && k !== undefined) return k;
            }
            return fallback;
        }

        if (type === 'monster' || type === 'creature') {
            const actions = [
                { id: 'look', label: 'Look', key: keyFor('look', 'l') },
                { id: 'target', label: 'Target', key: (r === 'silq' ? '*' : keyFor('target', '*')) },
                { id: 'fire', label: 'Fire at', key: keyFor('fire', 'f') },
                { id: 'throw', label: 'Throw at', key: keyFor('throw', 'v') }
            ];
            if (r === 'silq') actions.push({ id: 'song', label: 'Song at', key: 's' });
            else if (r === 'frogcomposband' || r === 'hengband') actions.push({ id: 'cast', label: 'Cast at', key: 'm' }, { id: 'power', label: 'Power at', key: 'U' });
            else if (r !== 'brogue' && r !== 'rogue') actions.push({ id: 'cast', label: 'Cast at', key: keyFor('cast', 'm') });
            if (r === 'dcss') actions.push({ id: 'examine', label: 'Examine', key: 'v' });
            else if (r === 'brogue') actions.push({ id: 'examine', label: 'Examine', key: 'x' });
            else if (r === 'angband' || r === 'silq' || r === 'frogcomposband' || r === 'hengband') actions.push({ id: 'recall', label: 'Recall', key: '/' });
            return actions;
        }
        if (type === 'item') return [{ id: 'walk_to', label: 'Walk to', key: null }, { id: 'pickup', label: 'Pick up', key: keyFor('pickup', 'g') }, { id: 'examine', label: 'Examine', key: (r === 'silq' ? 'x' : keyFor('examine', 'I')) }];
        if (type === 'door') {
            const acts = [{ id: 'open', label: 'Open', key: keyFor('open', 'o') }, { id: 'close', label: 'Close', key: keyFor('close', 'c') }];
            if (r !== 'brogue' && r !== 'rogue') acts.push({ id: 'bash', label: 'Bash', key: (r === 'silq' ? 'b' : keyFor('bash', 'B')) });
            if (r !== 'brogue' && r !== 'rogue') acts.push({ id: 'disarm', label: 'Disarm', key: keyFor('disarm', 'D') });
            return acts;
        }
        if (type === 'trap') return (r === 'brogue' || r === 'rogue') ? [{ id: 'look', label: 'Inspect Trap', key: r === 'rogue' ? '^' : 'x' }] : [{ id: 'disarm', label: 'Disarm', key: keyFor('disarm', 'D') }];
        if (type === 'rubble') return [{ id: 'tunnel', label: 'Tunnel', key: keyFor('tunnel', 'T') }, { id: 'alter', label: 'Alter', key: (r === 'silq' ? '/' : keyFor('alter', '+')) }];
        if (type === 'stair' || type === 'stairs' || type === 'staircase') return [{ id: 'stairs_up', label: 'Stairs Up', key: keyFor('stairs_up', '<') }, { id: 'stairs_down', label: 'Stairs Down', key: keyFor('stairs_down', '>') }];
        if (type === 'altar') {
            if (r === 'dcss') return [{ id: 'pray', label: 'Pray / Join God', key: 'p' }, { id: 'power', label: 'Divine Ability', key: 'a' }];
            if (r === 'ryod') return [{ id: 'pray', label: 'Pray at Altar', key: 'p' }];
            if (r === 'brogue') return [{ id: 'pickup', label: 'Take from Altar', key: 'g' }];
            if (r === 'nethack') return [{ id: 'pray', label: 'Pray', key: '#pray' }, { id: 'offer', label: 'Offer Sacrifice', key: '#offer' }];
            return [{ id: 'look', label: 'Inspect Altar', key: keyFor('look', 'l') }];
        }
        if (type === 'fountain') {
            if (r !== 'nethack') return [{ id: 'quaff', label: 'Drink Fountain', key: keyFor('quaff', 'q') }];
            return [{ id: 'dip', label: 'Dip Item', key: '#dip' }, { id: 'quaff', label: 'Drink Fountain', key: keyFor('quaff', 'q') }];
        }
        if (type === 'store') {
            return [{ id: 'walk_to', label: 'Enter Store', key: null }, { id: 'look', label: 'Look', key: keyFor('look', 'l') }];
        }

        // Generic feature
        return [
            { id: 'open', label: 'Open', key: keyFor('open', 'o') },
            { id: 'close', label: 'Close', key: keyFor('close', 'c') },
            { id: 'disarm', label: 'Disarm', key: keyFor('disarm', 'D') },
            { id: 'bash', label: 'Bash', key: (r === 'silq' ? 'b' : keyFor('bash', 'B')) },
            { id: 'tunnel', label: 'Tunnel', key: keyFor('tunnel', 'T') },
            { id: 'alter', label: 'Alter', key: (r === 'silq' ? '/' : keyFor('alter', '+')) },
            { id: 'stairs_up', label: 'Stairs Up', key: keyFor('stairs_up', '<') },
            { id: 'stairs_down', label: 'Stairs Down', key: keyFor('stairs_down', '>') }
        ];
    }

    function ensureContainer() {
        if (typeof document === 'undefined') return null;
        let c = document.getElementById('entity-context-actions');
        if (!c) {
            const popover = document.getElementById('entity-inspect-popover');
            if (!popover) return null;
            c = document.createElement('div');
            c.id = 'entity-context-actions';
            c.className = 'entity-context-actions';
            popover.appendChild(c);
        }
        return c;
    }

    function render(entity, realm, frame, opts) {
        if (typeof document === 'undefined') return;

        opts = opts || {};
        const container = opts.container || ensureContainer();
        if (!container) return;

        const actions = buildActionsForEntity(entity, realm, frame);
        container.textContent = '';

        if (!actions.length) {
            container.classList.add('hidden');
            return;
        }

        container.classList.remove('hidden');

        const lang = (typeof window !== 'undefined' && window.__langMode) || 'en';
        const ACT_JP = {
            'Look': '視認', 'Target': '標的', 'Fire at': '射撃', 'Throw at': '投擲',
            'Song at': '歌', 'Cast at': '詠唱', 'Power at': '特殊能力', 'Examine': '調査',
            'Recall': '想起', 'Walk to': '移動', 'Pick up': '拾う', 'Open': '開く',
            'Close': '閉じる', 'Bash': '強打', 'Disarm': '解除', 'Tunnel': '掘削',
            'Alter': '変更', 'Stairs Up': '上り階段', 'Stairs Down': '下り階段',
            'Pray': '祈る', 'Offer Sacrifice': '捧げる', 'Drink Fountain': '飲む', 'Dip Item': '浸す'
        };

        for (let i = 0; i < actions.length; i++) {
            const act = actions[i];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'entity-action-btn';
            btn.setAttribute('data-action-id', act.id);

            if (act.key) {
                btn.setAttribute('data-key', act.key);
                const kbd = document.createElement('kbd');
                kbd.className = 'entity-action-kbd';
                kbd.textContent = `[${act.key}]`;
                btn.appendChild(kbd);
            }

            const labelSpan = document.createElement('span');
            const jpLbl = ACT_JP[act.label] || act.label;
            labelSpan.textContent = (lang === 'jp') ? jpLbl : (lang === 'bilingual' && ACT_JP[act.label] ? `${act.label} (${jpLbl})` : act.label);
            btn.appendChild(labelSpan);

            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window !== 'undefined' && window.chronicleManager?.dismissEntityPopover) window.chronicleManager.dismissEntityPopover();
                if (act.id === 'walk_to' && entity && typeof entity.x === 'number') {
                    window.__app?.input?.startMinimapAutoNav?.(entity.x, entity.y, frame);
                    return;
                }
                if (act.id === 'pickup' && entity && typeof entity.x === 'number' && frame && frame.player && (entity.x !== frame.player.x || entity.y !== frame.player.y)) {
                    window.__app?.input?.startMinimapAutoNav?.(entity.x, entity.y, frame, { pickupOnArrival: true });
                    return;
                }
                const d = opts.dispatcher || (typeof window !== 'undefined' && window.__app && window.__app.dispatcher) || null;
                const glyph = (entity && (entity.glyph || entity.char)) || null;
                if (act.id === 'recall') {
                    if (glyph && d && typeof d.run === 'function') d.run({ sequence: ['/', glyph] });
                    else if (glyph && window.__app?.network?.sendKey) { window.__app.network.sendKey('/'); window.__app.network.sendKey(glyph); }
                    else window.chronicleManager?.inspectEntity?.(entity);
                    return;
                }
                const rx = String(realm || (frame && frame.realm) || 'angband').toLowerCase();
                const hasXY = Boolean(entity && typeof entity.x === 'number' && typeof entity.y === 'number');
                let sentXY = false;
                if ((act.id === 'fire' || act.id === 'throw' || act.id === 'cast' || act.id === 'power' || act.id === 'target' || act.id === 'look') && hasXY && rx !== 'silq' && rx !== 'nethack') {
                    sentXY = Boolean(window.__app?.network?.sendTargetXY?.(entity.x, entity.y));
                    if (act.id === 'target' && sentXY) return;
                }
                const targetArg = (sentXY && (act.id === 'fire' || act.id === 'throw' || act.id === 'cast' || act.id === 'power')) ? '5' : entity;
                const onPlayerTile = Boolean(entity && frame && frame.player && entity.x === frame.player.x && entity.y === frame.player.y);
                const intentObj = { verb: act.id, key: act.key, target: targetArg, x: entity.x, y: entity.y, glyph };
                if (String(entity && (entity.type || entity.kind) || '').toLowerCase() === 'item' && act.id === 'examine' && onPlayerTile) {
                    intentObj.source = 'floor';
                    intentObj.item = entity;
                }
                if (d && typeof d.run === 'function') d.run(intentObj);
                else if (act.key) ((typeof window !== 'undefined' && (window.__app?.network || window.network)) || null)?.sendKey?.(act.key);
            });
            container.appendChild(btn);
        }
    }
    return Object.freeze({ buildActionsForEntity, render });
});
