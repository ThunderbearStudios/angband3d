/**
 * realm-unique-bar.js — 9-Realm Exclusive Authentic Action Toolbar (#w6-realm-unique-bar)
 * Pure presentation & authentic realm key routing (0 fabricated mechanics).
 * Bundled in tactical-hud.min.js (0 B impact on boot+game.min.js.br).
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.RealmUniqueBar = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    let _lastSig = '';

    const REALM_META = Object.freeze({
        angband: { badge: '⚔ Angband', title: 'Iron Crown of Morgoth (Angband 4.2.6)' },
        silq: { badge: '👑 Sil-Q', title: 'Silmaril & Songs of Power (Sil-Q)' },
        frogcomposband: { badge: '◈ FCB', title: 'Courts of Chaos & Overworld (FrogComposband)' },
        hengband: { badge: '⛩ Hengband', title: 'Scrolls of the Five Rings (Hengband)' },
        nethack: { badge: '🏺 NetHack', title: 'Amulet of Yendor & Conducts (NetHack 3.6.7)' },
        dcss: { badge: '🐙 DCSS', title: 'Orb of Zot & Pantheon (DCSS)' },
        brogue: { badge: '🔥 Brogue', title: 'Lumenstones & Runics (Brogue CE)' },
        rogue: { badge: '🗝 Rogue', title: 'Dungeons of Doom 1980 (Rogue)' },
        ryod: { badge: '🩸 RYOD', title: 'Shattered Reliquary (Roll Your Own Death)' }
    });

    function buildSpec(frame, realm) {
        const r = String(realm || (frame && frame.realm) || 'angband').toLowerCase();
        const p = (frame && frame.player) || {};
        const depth = Number(p.depth || 0);
        const cls = String(p.class || '').toLowerCase();
        const isSilQForge = Boolean(frame && (frame.forge || p.at_forge));
        const meta = REALM_META[r] || REALM_META.angband;
        const chips = [];

        if (r === 'angband') {
            chips.push({ id: 'quiver', label: 'Quiver', key: '|', hint: 'Inspect quivered missiles [|]' });
            if (/rogue|burglar|thief/.test(cls)) {
                chips.push({ id: 'steal', label: 'Steal', key: 's', hint: 'Pickpocket adjacent monster [s]' });
            }
            chips.push({ id: 'knowledge', label: 'Knowledge', key: '~', hint: 'Browse lore, uniques & artifacts [~]' });
            chips.push({ id: 'ignore', label: 'Ignore / Squelch', key: 'k', hint: 'Mark unwanted junk to ignore or destroy [k]' });
        } else if (r === 'silq') {
            chips.push({ id: 'song', label: '♫ Song', key: 's', hint: 'Sing a Song of Power [s]' });
            chips.push({ id: 'skills', label: 'Skills', key: 'tab', hint: 'Open Skill Tree & Abilities [Tab]' });
            chips.push({ id: 'smithing', label: 'Smith', key: '0', hint: 'Forge / Smith craft screen [0]', active: isSilQForge });
            chips.push({ id: 'stealth', label: 'Stealth', key: 'S', hint: 'Toggle Stealth Mode [S]' });
            chips.push({ id: 'play_horn', label: 'Horn', key: 'p', hint: 'Sound a war-horn [p]' });
            chips.push({ id: 'exchange', label: 'Exchange Places', key: 'X', hint: 'Exchange places with adjacent foe/ally [X]' });
        } else if (r === 'frogcomposband' || r === 'hengband') {
            chips.push({ id: 'power', label: 'Power', key: 'U', hint: 'Use innate racial/class power [U]' });
            chips.push({ id: 'pet', label: 'Pet Cmd', key: 'p', hint: 'Command pets/companions [p]' });
            chips.push({ id: 'quests', label: 'Quests', key: 'C-q', hint: 'View active quests & bounties [Ctrl+Q]' });
            if (depth === 0) {
                chips.push({ id: 'overland', label: 'Overland', key: '<', hint: 'Step out onto Wilderness map [<]' });
            }
            if (r === 'frogcomposband') {
                chips.push({ id: 'mutations', label: 'Traits', key: 'C', hint: 'Character sheet, fame & mutations [C]' });
            }
            chips.push({ id: 'search_mode', label: 'Search Mode', key: 'S', hint: 'Toggle searching mode [S]' });
        } else if (r === 'nethack') {
            chips.push({ id: 'pray', label: '🙏 Pray', key: '#pray', hint: 'Beseech your deity [#pray]' });
            chips.push({ id: 'offer', label: 'Offer', key: '#offer', hint: 'Offer a corpse at an altar [#offer]' });
            chips.push({ id: 'dip', label: 'Dip', key: '#dip', hint: 'Dip item in fountain or potion [#dip]' });
            chips.push({ id: 'engrave', label: 'Elbereth', key: 'E', hint: 'Engrave onto the dungeon floor [E]' });
            chips.push({ id: 'kick', label: 'Kick', key: 'C-d', hint: 'Kick door, chest, or foe [Ctrl+D]' });
            chips.push({ id: 'untrap', label: 'Untrap', key: '#untrap', hint: 'Disarm trap or chest [#untrap]' });
            chips.push({ id: 'loot', label: 'Loot', key: '#loot', hint: 'Open adjacent chest or sack [#loot]' });
            chips.push({ id: 'enhance', label: 'Enhance', key: '#enhance', hint: 'Advance weapon & spell skills [#enhance]' });
        } else if (r === 'dcss') {
            chips.push({ id: 'autofight', label: 'Auto-Fight', key: 'tab', hint: 'Attack nearest hostile or step toward it [Tab]' });
            chips.push({ id: 'ability', label: 'Ability', key: 'a', hint: 'Invoke divine or innate ability [a]' });
            chips.push({ id: 'evoke', label: 'Evoke', key: 'V', hint: 'Evoke wand, rod, or misc evocable [V]' });
            chips.push({ id: 'religion', label: 'Religion', key: '^', hint: 'Inspect deity & piety [^]' });
            chips.push({ id: 'skills', label: 'Skills', key: 'm', hint: 'Inspect skill aptitudes & training [m]' });
            chips.push({ id: 'travel', label: 'Travel', key: 'G', hint: 'Interlevel travel [G]' });
        } else if (r === 'brogue') {
            chips.push({ id: 'rest', label: 'Rest', key: 'z', hint: 'Rest until healed [z]' });
            chips.push({ id: 'apply', label: 'Apply', key: 'a', hint: 'Apply staff, wand, charm, or item [a]' });
            chips.push({ id: 'search', label: 'Search', key: 's', hint: 'Search for hidden doors & traps [s]' });
            chips.push({ id: 'discoveries', label: 'Discovered', key: 'D', hint: 'View identified items [D]' });
        } else if (r === 'rogue') {
            chips.push({ id: 'id_trap', label: 'ID Trap', key: '^', hint: 'Identify adjacent floor trap [^]' });
            chips.push({ id: 'search', label: 'Search', key: 's', hint: 'Search adjacent squares [s]' });
            chips.push({ id: 'discoveries', label: 'Discovered', key: 'D', hint: 'List discovered items [D]' });
            chips.push({ id: 'eat', label: 'Eat', key: 'e', hint: 'Eat food ration [e]' });
        } else if (r === 'ryod') {
            chips.push({ id: 'ryod_codex', label: '📖 Codex [~]', key: 'ryod:codex', hint: 'Open Campaign Codex [~]' });
            if (frame && frame.ryodStory && frame.ryodStory.trueNameUnlocked && !frame.ryodStory.trueNameInvoked) {
                chips.push({ id: 'ryod_truename', label: '🗣️ True Name [N]', key: 'N', hint: 'Invoke Nemesis True Name [N]' });
            }
            chips.push({ id: 'boons', label: 'Boons', key: 'B', hint: 'Inspect Chimera Boons & Devil Pacts [B]' });
            chips.push({ id: 'avatar', label: 'Avatar', key: 'U', hint: 'Unleash Avatar Innate Power [U]' });
            chips.push({ id: 'cast', label: 'Powers', key: 'm', hint: 'Songs, Stances, Powers & Deity [m]' });
            chips.push({ id: 'smith', label: 'Anvil', key: '0', hint: 'Forge/Temper weapon on Mithril Anvil [0]' });
            chips.push({ id: 'pray', label: 'Pray / Pact', key: 'p', hint: 'Interact with Altar, Pact Shrine, Lore Stele, Fountain or Cage [p]' });
        }

        return { realm: r, badge: meta.badge, title: meta.title, chips };
    }

    function ensureEl() {
        if (typeof document === 'undefined' || !document.body) return null;
        let el = document.getElementById('w6-realm-unique-bar');
        if (!el) {
            el = document.createElement('div');
            el.id = 'w6-realm-unique-bar';
            el.className = 'w6-realm-unique-bar';
            el.setAttribute('role', 'toolbar');
            el.setAttribute('aria-label', 'Realm Exclusive Actions');
            document.body.appendChild(el);
        }
        return el;
    }

    function dispatchChip(chip) {
        if (chip && chip.key === 'ryod:codex') {
            if (root && root.RyodStoryUI && typeof root.RyodStoryUI.openCodex === 'function') {
                root.RyodStoryUI.openCodex();
                return true;
            }
            return false;
        }
        const app = root && (root.__app || root.app);
        if (!app) return false;
        const net = app.network || app.net;
        if (chip.key && (String(chip.key).startsWith('#') || chip.key === 'C-q' || chip.key === '<') && net && typeof net.sendKey === 'function') {
            net.sendKey(chip.key);
            return true;
        }
        const disp = app.dispatcher || (root && root.CommandDispatcher);
        if (disp && typeof disp.run === 'function') {
            return disp.run({ verb: chip.id, key: chip.key });
        }
        if (net && typeof net.sendKey === 'function') {
            net.sendKey(chip.key);
            return true;
        }
        return false;
    }

    function isVisible(frame) {
        if (!frame || frame.phase !== 'play') return false;
        const ui = frame.ui || {};
        if ((ui.overlay && ui.overlay > 0) || ui.more) return false;
        if (typeof document !== 'undefined') {
            const birth = document.getElementById('birth-modal');
            const death = document.getElementById('death-modal');
            if ((birth && !birth.classList.contains('hidden')) || (death && !death.classList.contains('hidden'))) {
                return false;
            }
        }
        return true;
    }

    function sync() {
        // # ROOT-CAUSE: Floating top bar retired; realm-unique actions live inside #action-more-popover and CommandPalette
        if (typeof document !== 'undefined') {
            const stale = document.getElementById('w6-realm-unique-bar');
            if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
        }
        _lastSig = 'retired';
        return null;
    }

    return { buildSpec, dispatchChip, REALM_META, sync };
});
