(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ActionCatalog = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

        const VERB_BITS = Object.freeze([
        'quaff',      // bit 0  (1)
        'read',       // bit 1  (2)
        'eat',        // bit 2  (4)
        'aim',        // bit 3  (8)
        'use_staff',  // bit 4  (16)
        'zap',        // bit 5  (32)
        'activate',   // bit 6  (64)
        'fire',       // bit 7  (128)
        'throw',      // bit 8  (256)
        'wield',      // bit 9  (512)
        'takeoff',    // bit 10 (1024)
        'drop',       // bit 11 (2048)
        'inscribe',   // bit 12 (4096)
        'uninscribe', // bit 13 (8192)
        'refill',     // bit 14 (16384)
        'browse',     // bit 15 (32768)
        'study',      // bit 16 (65536)
        'cast',       // bit 17 (131072)
        'ignore',     // bit 18 (262144)
        'examine'     // bit 19 (524288)
    ]);

    const RAW_COMMANDS = [
        // Items Group
        { id: 'wield', group: 'items', icon: 'sword', labels: { en: 'Wield / Wear', jp: '装備する' }, desc: 'Equip weapon, armour, shield, or jewelry', synonyms: ['wear', 'equip', 'arm'], keys: { angband: 'w', silq: 'w', frogcomposband: 'w', hengband: 'w', nethack: 'w' }, target: 'item', itemFilter: 'equipment', primaryFor: ['weapon', 'armour', 'shield', 'ring', 'amulet', 'cloak', 'boots', 'gloves', 'helm', 'crown', 'bow', 'light'], needsIdle: true, atomic: false },
        { id: 'takeoff', group: 'items', icon: 'shield', labels: { en: 'Take Off', jp: '装備をはずす' }, desc: 'Remove worn gear back to your pack', synonyms: ['remove', 'unwield', 'unequip'], keys: { angband: 't', silq: 'r', frogcomposband: 't', hengband: 't', nethack: 'T' }, target: 'item', itemFilter: 'equipped', primaryFor: [], needsIdle: true, atomic: false },
        { id: 'drop', group: 'items', icon: 'drop', labels: { en: 'Drop', jp: '落とす' }, desc: 'Set an item down onto the dungeon floor', synonyms: ['discard', 'put_down'], keys: { angband: 'd', silq: 'd', frogcomposband: 'd', hengband: 'd', nethack: 'd' }, target: 'item', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'ignore', group: 'items', icon: 'trash', labels: { en: 'Ignore / Destroy', jp: '無視/破壊' }, desc: 'Squelch or destroy unwanted junk items', synonyms: ['destroy', 'squelch', 'trash', 'delete'], keys: { angband: 'k', silq: 'k', frogcomposband: 'k', hengband: 'k', nethack: null }, target: 'item', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'quaff', group: 'items', icon: 'potion', labels: { en: 'Quaff', jp: '飲む' }, desc: 'Drink a potion or elixir from your pack', synonyms: ['drink', 'potion', 'draught'], keys: { angband: 'q', silq: 'q', frogcomposband: 'q', hengband: 'q', nethack: 'q' }, target: 'item', itemFilter: 'potion', primaryFor: ['potion'], needsIdle: true, atomic: false },
        { id: 'read', group: 'items', icon: 'scroll', labels: { en: 'Read', jp: '読む' }, desc: 'Recite a magical scroll or parchment', synonyms: ['scroll', 'recite'], keys: { angband: 'r', silq: null, frogcomposband: 'r', hengband: 'r', nethack: 'r' }, target: 'item', itemFilter: 'scroll', primaryFor: ['scroll'], needsIdle: true, atomic: false },
        { id: 'eat', group: 'items', icon: 'food', labels: { en: 'Eat', jp: '食べる' }, desc: 'Consume rations, herbs, or dungeon food', synonyms: ['food', 'consume', 'ration', 'mushroom'], keys: { angband: 'E', silq: 'E', frogcomposband: 'E', hengband: 'E', nethack: 'e' }, target: 'item', itemFilter: 'food', primaryFor: ['food'], needsIdle: true, atomic: false },
        { id: 'aim', group: 'items', icon: 'wand', labels: { en: 'Aim Wand', jp: '振る(魔法棒)' }, desc: 'Discharge a magical wand along a sightline', synonyms: ['wand', 'shoot_wand', 'evoke'], keys: { angband: 'a', silq: null, frogcomposband: 'a', hengband: 'a', nethack: 'z' }, target: 'item+dir', itemFilter: 'wand', primaryFor: ['wand'], needsIdle: true, atomic: false },
        { id: 'use_staff', group: 'items', icon: 'staff', labels: { en: 'Use Staff', jp: '使う(杖)' }, desc: 'Invoke the charge held within a staff', synonyms: ['staff', 'strike_staff'], keys: { angband: 'u', silq: 'a', frogcomposband: 'u', hengband: 'u', nethack: 'a' }, target: 'item', itemFilter: 'staff', primaryFor: ['staff'], needsIdle: true, atomic: false },
        { id: 'zap', group: 'items', icon: 'rod', labels: { en: 'Zap Rod', jp: '使う(ロッド)' }, desc: 'Release a rechargeable rod effect', synonyms: ['rod', 'discharge'], keys: { angband: 'z', silq: null, frogcomposband: 'z', hengband: 'z', nethack: 'z' }, target: 'item', itemFilter: 'rod', primaryFor: ['rod'], needsIdle: true, atomic: false },
        { id: 'activate', group: 'items', icon: 'activate', labels: { en: 'Activate / Sound Horn', jp: '始動する' }, desc: 'Trigger an artifact ability or magical horn', synonyms: ['artifact', 'trigger', 'invoke'], keys: { angband: 'A', silq: 'p', frogcomposband: 'A', hengband: 'A', nethack: 'a' }, target: 'item', itemFilter: 'activatable', primaryFor: [], needsIdle: true, atomic: false },
        { id: 'use', group: 'items', icon: 'use', labels: { en: 'Use Item', jp: '使う' }, desc: 'Apply a tool, kit, or usable dungeon item', synonyms: ['item', 'apply'], keys: { angband: 'U', silq: 'u', frogcomposband: null, hengband: null, nethack: 'a' }, target: 'item', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'play_horn', group: 'items', icon: 'horn', labels: { en: 'Play Horn', jp: '角笛を吹く' }, desc: 'Sound a war-horn to rally or scatter foes', synonyms: ['horn', 'instrument', 'play', 'music'], keys: { angband: null, silq: 'p', frogcomposband: null, hengband: null, nethack: 'a' }, target: 'item', itemFilter: 'horn', primaryFor: ['horn'], needsIdle: true, atomic: false },
        { id: 'fire', group: 'items', icon: 'bow', labels: { en: 'Fire', jp: '射撃' }, desc: 'Shoot quivered arrows, bolts, or pebbles', synonyms: ['shoot', 'bow', 'arrow', 'quiver', 'missile'], keys: { angband: 'f', silq: 'f', frogcomposband: 'f', hengband: 'f', nethack: 'f' }, target: 'item+dir', itemFilter: 'bow', primaryFor: ['bow', 'sling', 'crossbow'], needsIdle: true, atomic: false },
        { id: 'throw', group: 'items', icon: 'throw', labels: { en: 'Throw', jp: '投げる' }, desc: 'Hurl a carried weapon, flask, or object', synonyms: ['toss', 'hurl', 'launch'], keys: { angband: 'v', silq: 't', frogcomposband: 'v', hengband: 'v', nethack: 't' }, target: 'item+dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'inscribe', group: 'items', icon: 'inscribe', labels: { en: 'Inscribe', jp: '銘を刻む' }, desc: 'Mark an item with an annotation or macro tag', synonyms: ['label', 'tag', 'name'], keys: { angband: '{', silq: '{', frogcomposband: '{', hengband: '{', nethack: '{' }, target: 'item', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'uninscribe', group: 'items', icon: 'uninscribe', labels: { en: 'Uninscribe', jp: '銘を消す' }, desc: 'Erase an existing custom item inscription', synonyms: ['erase', 'unlabel'], keys: { angband: '}', silq: null, frogcomposband: '}', hengband: '}', nethack: '}' }, target: 'item', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'refill', group: 'items', icon: 'lamp', labels: { en: 'Refill Light', jp: '光源を補給' }, desc: 'Top up your lantern or torch with fresh fuel', synonyms: ['fuel', 'oil', 'lantern', 'torch'], keys: { angband: 'F', silq: null, frogcomposband: 'F', hengband: 'F', nethack: 'a' }, target: 'item', itemFilter: 'light', primaryFor: [], needsIdle: true, atomic: false },
        { id: 'examine', group: 'items', icon: 'inspect', labels: { en: 'Examine Item', jp: '調べる' }, desc: 'Read detailed stats, flags, and lore for an item', synonyms: ['inspect', 'identify', 'describe'], keys: { angband: 'I', silq: 'x', frogcomposband: 'I', hengband: 'I', nethack: ':' }, target: 'item', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },

        // Magic / Abilities Group
        { id: 'cast', group: 'magic', icon: 'magic', labels: { en: 'Cast Spell', jp: '詠唱' }, desc: 'Cast a memorized spell or invoke a prayer', synonyms: ['spell', 'pray', 'magic', 'incant'], keys: { angband: 'm', silq: null, frogcomposband: 'm', hengband: 'm', nethack: 'Z' }, target: 'spell', itemFilter: 'book', primaryFor: ['book'], needsIdle: true, atomic: false },
        { id: 'browse', group: 'magic', icon: 'book', labels: { en: 'Browse Book', jp: '閲覧' }, desc: 'Open your spellbooks to inspect mana costs', synonyms: ['read_book', 'peruse'], keys: { angband: 'b', silq: null, frogcomposband: 'b', hengband: 'b', nethack: 'r' }, target: 'item', itemFilter: 'book', primaryFor: [], needsIdle: true, atomic: false },
        { id: 'study', group: 'magic', icon: 'study', labels: { en: 'Study Spells', jp: '学習' }, desc: 'Learn new spells or prayers from your books', synonyms: ['learn', 'memorize', 'gain_spells'], keys: { angband: 'G', silq: null, frogcomposband: 'G', hengband: 'G', nethack: 'r' }, target: 'item', itemFilter: 'book', primaryFor: [], needsIdle: true, atomic: false },
        { id: 'song', group: 'magic', icon: 'music', labels: { en: 'Sing Song', jp: '歌う' }, desc: 'Perform a Sil-Q song of power or stealth', synonyms: ['sing', 'music', 'chant'], keys: { angband: null, silq: 's', frogcomposband: null, hengband: null, nethack: null }, target: 'menu', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'abilities', group: 'magic', icon: 'tree', labels: { en: 'Abilities / Skills', jp: '能力/技能' }, desc: 'Browse your skill tree or unlock abilities', synonyms: ['skills', 'tree', 'talents'], keys: { angband: null, silq: 'tab', frogcomposband: null, hengband: null, nethack: 'C' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'smithing', group: 'magic', icon: 'anvil', labels: { en: 'Smithing', jp: '鍛冶' }, desc: 'Open the forge craft menu at an anvil', synonyms: ['forge', 'craft', 'smith'], keys: { angband: null, silq: '0', frogcomposband: null, hengband: null, nethack: null }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'smith', group: 'magic', icon: 'anvil', labels: { en: 'Smith / Anvil', jp: '鍛造' }, desc: 'Hammer and temper weapons or armour', synonyms: ['anvil', 'temper'], keys: { angband: null, silq: '0', frogcomposband: null, hengband: null, nethack: null }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'power', group: 'magic', icon: 'power', labels: { en: 'Use Power', jp: '特殊能力' }, desc: 'Activate innate racial, class, or mutation powers', synonyms: ['mutation', 'racial_power', 'class_power'], keys: { angband: null, silq: null, frogcomposband: 'U', hengband: 'U', nethack: '#' }, target: 'menu', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'pet', group: 'magic', icon: 'pet', labels: { en: 'Pet / Minion Command', jp: 'ペットへの指示' }, desc: 'Issue tactics and orders to allied companions', synonyms: ['minion', 'companion', 'summon'], keys: { angband: null, silq: null, frogcomposband: 'p', hengband: 'p', nethack: 'C' }, target: 'menu', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        // Action / Terrain Group
        { id: 'tunnel', group: 'action', icon: 'pickaxe', labels: { en: 'Tunnel', jp: '掘る' }, desc: 'Carve through quartz veins, rubble, or granite', synonyms: ['dig', 'mine'], keys: { angband: 'T', silq: 'T', frogcomposband: 'T', hengband: 'T', nethack: 'a' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'open', group: 'action', icon: 'door-open', labels: { en: 'Open Door / Chest', jp: '開ける' }, desc: 'Open or pick the lock on a door or chest', synonyms: ['door', 'chest', 'unlock'], keys: { angband: 'o', silq: 'o', frogcomposband: 'o', hengband: 'o', nethack: 'o' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'close', group: 'action', icon: 'door-closed', labels: { en: 'Close Door', jp: '閉める' }, desc: 'Shut an adjacent doorway to block pursuit', synonyms: ['shut'], keys: { angband: 'c', silq: 'c', frogcomposband: 'c', hengband: 'c', nethack: 'c' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'bash', group: 'action', icon: 'shield-bash', labels: { en: 'Bash Door', jp: '体当たり' }, desc: 'Shoulder-charge a stuck or jammed doorway', synonyms: ['force', 'smash', 'break'], keys: { angband: null, silq: 'b', frogcomposband: 'B', hengband: 'B', nethack: 'a' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'spike', group: 'action', icon: 'spike', labels: { en: 'Jam / Spike Door', jp: 'くさびを打つ' }, desc: 'Drive an iron spike to wedge a door shut', synonyms: ['jam', 'wedge', 'spike'], keys: { angband: null, silq: null, frogcomposband: 'j', hengband: 'j', nethack: null }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'disarm', group: 'action', icon: 'trap', labels: { en: 'Disarm Trap', jp: 'トラップ解除' }, desc: 'Safely disable a spotted trap or lock', synonyms: ['trap', 'untrap'], keys: { angband: 'D', silq: 'D', frogcomposband: 'D', hengband: 'D', nethack: 'u' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'alter', group: 'action', icon: 'alter', labels: { en: 'Alter / Attack Feature', jp: '手を加える' }, desc: 'Context action on any adjacent tile or trap', synonyms: ['modify'], keys: { angband: '+', silq: '/', frogcomposband: '+', hengband: '+', nethack: 'a' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'exchange', group: 'action', icon: 'exchange', labels: { en: 'Exchange / Swap', jp: '持ち替え/入替' }, desc: 'Swap ready backup weapon or exchange places with adjacent foe/ally (Sil-Q)', synonyms: ['swap', 'switch_weapon', 'exchange_places'], keys: { angband: null, silq: 'X', frogcomposband: null, hengband: null, nethack: 'x' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'steal', group: 'action', icon: 'steal', labels: { en: 'Steal', jp: '盗む' }, desc: 'Pilfer loot or cut purses from a nearby foe', synonyms: ['pickpocket', 'rob'], keys: { angband: 's', silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'rest', group: 'action', icon: 'rest', labels: { en: 'Rest', jp: '休憩' }, desc: 'Recover HP, mana, and status safely in place', synonyms: ['sleep', 'heal', 'wait'], keys: { angband: 'R', silq: '%', frogcomposband: 'R', hengband: 'R', nethack: '.' }, target: 'prompt', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'pickup', group: 'action', icon: 'pickup', labels: { en: 'Pick Up', jp: '拾う' }, desc: 'Gather treasure or gear beneath your feet', synonyms: ['get', 'take', 'grab'], keys: { angband: 'g', silq: 'g', frogcomposband: 'g', hengband: 'g', nethack: ',' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'hold', group: 'action', icon: 'hold', labels: { en: 'Hold / Wait 1 Turn', jp: '待機' }, desc: 'Hold position and let monsters advance a turn', synonyms: ['stay', 'pass', 'wait'], keys: { angband: ',', silq: 'z', frogcomposband: ',', hengband: ',', nethack: '.' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'walk', group: 'action', icon: 'walk', labels: { en: 'Walk / Step', jp: '歩行' }, desc: 'Step onto a tile without auto-attacking', synonyms: ['step', 'move'], keys: { angband: ';', silq: ';', frogcomposband: ';', hengband: ';', nethack: 'm' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'run', group: 'action', icon: 'run', labels: { en: 'Run / Dash', jp: '走る' }, desc: 'Sprint down a corridor until danger or a junction', synonyms: ['dash', 'sprint'], keys: { angband: '.', silq: '.', frogcomposband: '.', hengband: '.', nethack: 'g' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'search_mode', group: 'action', icon: 'search', labels: { en: 'Search / Stealth Mode', jp: '探索/隠密モード' }, desc: 'Toggle careful searching or stealth stance', synonyms: ['stealth', 'stance'], keys: { angband: null, silq: 'S', frogcomposband: 'S', hengband: 'S', nethack: 's' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'search', group: 'action', icon: 'search', labels: { en: 'Search Surrounding', jp: '探索' }, desc: 'Scan adjacent walls and floors for hidden doors', synonyms: ['investigate', 'find'], keys: { angband: null, silq: null, frogcomposband: 'S', hengband: 'S', nethack: 's' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'explore', group: 'action', icon: 'compass', labels: { en: 'Auto-Explore', jp: '自動探索' }, desc: 'Automatically navigate unexplored dungeon tiles', synonyms: ['autoexplore', 'scout'], keys: { angband: 'Alt+E', silq: 'Alt+E', frogcomposband: 'Alt+E', hengband: 'Alt+E', nethack: 'Alt+E' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'travel', group: 'action', icon: 'path', labels: { en: 'Travel / Pathfind', jp: '移動' }, desc: 'Pathfind directly toward stairs or known tiles', synonyms: ['path', 'navigate', 'goto'], keys: { angband: null, silq: null, frogcomposband: '`', hengband: '`', nethack: '_' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'stairs_up', group: 'action', icon: 'stairs-up', labels: { en: 'Go Up Stairs', jp: '階段を昇る' }, desc: 'Ascend to a shallower depth or the surface town', synonyms: ['ascend', 'up'], keys: { angband: '<', silq: '<', frogcomposband: '<', hengband: '<', nethack: '<' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'stairs_down', group: 'action', icon: 'stairs-down', labels: { en: 'Go Down Stairs', jp: '階段を降りる' }, desc: 'Descend deeper into the dungeon depths', synonyms: ['descend', 'down'], keys: { angband: '>', silq: '>', frogcomposband: '>', hengband: '>', nethack: '>' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'repeat', group: 'action', icon: 'repeat', labels: { en: 'Repeat Previous', jp: '繰り返す' }, desc: 'Execute your last action one more time', synonyms: ['redo', 'again'], keys: { angband: 'n', silq: 'n', frogcomposband: 'n', hengband: 'n', nethack: 'n' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'count', group: 'action', icon: 'counter', labels: { en: 'Repeat Count Prefix', jp: '回数指定' }, desc: 'Enter a numeric repeat count for the next action', synonyms: ['times', 'multiplier', 'repeat_count'], keys: { angband: '0', silq: 'R', frogcomposband: '0', hengband: '0', nethack: '0' }, target: 'prompt', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },

        { id: 'pray', group: 'action', icon: 'pray', labels: { en: 'Pray / Kneel', jp: '祈る' }, desc: 'Beseech your deity for aid, curing, or boons', synonyms: ['kneel', 'worship', 'altar'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: '#pray' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'offer', group: 'action', icon: 'altar', labels: { en: 'Offer / Sacrifice', jp: '捧げる' }, desc: 'Lay a corpse upon an altar to appease your god', synonyms: ['sacrifice'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: '#offer' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'dip', group: 'action', icon: 'potion', labels: { en: 'Dip Item', jp: '浸す' }, desc: 'Submerge gear into a fountain or potion vial', synonyms: ['submerge'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: '#dip' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'chat', group: 'action', icon: 'chat', labels: { en: 'Chat / Talk', jp: '話す' }, desc: 'Speak with shopkeepers, Oracle, or dungeon NPCs', synonyms: ['talk', 'speak'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: '#chat' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'loot', group: 'action', icon: 'chest', labels: { en: 'Loot / Open Container', jp: '漁る' }, desc: 'Rummage inside chests, sacks, or boxes nearby', synonyms: ['plunder'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: '#loot' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'force', group: 'action', icon: 'lock', labels: { en: 'Force Lock', jp: 'こじ開ける' }, desc: 'Pry open a locked container using your blade', synonyms: ['pry'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: '#force' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'kick', group: 'action', icon: 'kick', labels: { en: 'Kick Door / Foe', jp: '蹴る' }, desc: 'Deliver a heavy boot to a locked door or monster', synonyms: ['boot'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: 'C-d' }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'engrave', group: 'action', icon: 'inscribe', labels: { en: 'Engrave (Elbereth)', jp: '床に刻む' }, desc: 'Trace protective runes or wards onto the floor', synonyms: ['elbereth', 'write_floor'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: 'E' }, target: 'prompt', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'id_trap', group: 'action', icon: 'trap', labels: { en: 'Identify Trap', jp: '罠を調べる' }, desc: 'Inspect an adjacent floor trap to learn its type', synonyms: ['identify_trap', 'trap_type'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'dir', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'autofight', group: 'action', icon: 'sword', labels: { en: 'Auto-Fight', jp: '自動攻撃' }, desc: 'Advance and strike the nearest hostile foe', synonyms: ['auto_fight', 'tab_attack'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        // Information / Manage Group
        { id: 'inventory', group: 'info', icon: 'pack', labels: { en: 'Inventory', jp: '持ち物一覧' }, desc: 'Open your carried backpack items and weights', synonyms: ['inven', 'pack', 'items', 'bag'], keys: { angband: 'i', silq: 'i', frogcomposband: 'i', hengband: 'i', nethack: 'i' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'equipment', group: 'info', icon: 'shield', labels: { en: 'Equipment', jp: '装備品一覧' }, desc: 'Inspect equipped weapons, armour, rings, and light', synonyms: ['equip', 'gear', 'worn'], keys: { angband: 'e', silq: 'e', frogcomposband: 'e', hengband: 'e', nethack: '[' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'quiver', group: 'info', icon: 'quiver', labels: { en: 'Quiver', jp: '矢筒' }, desc: 'View quivered missiles and ready ammunition slots', synonyms: ['ammo', 'arrows', 'bolts', 'shots'], keys: { angband: '|', silq: null, frogcomposband: null, hengband: null, nethack: 'Q' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'look', group: 'info', icon: 'eye', labels: { en: 'Look / Inspect Target', jp: 'マップ調査' }, desc: 'Survey tiles, monsters, and loot across the room', synonyms: ['view', 'inspect', 'survey'], keys: { angband: 'l', silq: 'l', frogcomposband: 'l', hengband: 'l', nethack: ';' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'target', group: 'info', icon: 'target', labels: { en: 'Target', jp: 'ターゲット' }, desc: 'Lock ranged or spell aim onto a visible monster', synonyms: ['aim', 'reticle', 'lock'], keys: { angband: '*', silq: null, frogcomposband: '*', hengband: '*', nethack: ';' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'map', group: 'info', icon: 'map', labels: { en: 'Overview Map', jp: '全体マップ' }, desc: 'View the entire explored dungeon floor at a glance', synonyms: ['minimap', 'dungeon_map'], keys: { angband: 'M', silq: 'M', frogcomposband: 'M', hengband: 'M', nethack: 'M' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'locate', group: 'info', icon: 'locate', labels: { en: 'Locate Player', jp: '自分を中心' }, desc: 'Pan or recenter the tactical map around your hero', synonyms: ['center', 'recenter', 'find_self'], keys: { angband: 'L', silq: 'L', frogcomposband: 'L', hengband: 'L', nethack: '@' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: true },
        { id: 'char_sheet', group: 'info', icon: 'character', labels: { en: 'Character Sheet', jp: 'キャラクター情報' }, desc: 'View full attributes, resistances, kills, and history', synonyms: ['status', 'profile', 'stats', 'sheet'], keys: { angband: 'C', silq: '@', frogcomposband: 'C', hengband: 'C', nethack: 'C' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'knowledge', group: 'info', icon: 'scroll-knowledge', labels: { en: 'Knowledge Screen', jp: '知識' }, desc: 'Consult monster lore, artifacts, objects, and traps', synonyms: ['lore', 'artifacts', 'monsters', 'uniques'], keys: { angband: '~', silq: '~', frogcomposband: '~', hengband: '~', nethack: '\\' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'messages', group: 'info', icon: 'chat', labels: { en: 'Message History', jp: 'メッセージ履歴' }, desc: 'Scroll back through recent combat and event logs', synonyms: ['log', 'history', 'chat'], keys: { angband: 'C-p', silq: 'C-p', frogcomposband: 'C-p', hengband: 'C-p', nethack: 'C-p' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'save', group: 'manage', icon: 'save', labels: { en: 'Save and Exit', jp: 'セーブして終了' }, desc: 'Write your hero state cleanly to the save vault', synonyms: ['quit', 'exit', 'save_game'], keys: { angband: 'C-s', silq: 'C-s', frogcomposband: 'C-s', hengband: 'C-s', nethack: 'S' }, target: 'none', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'options', group: 'manage', icon: 'gear', labels: { en: 'Game Options', jp: 'オプション設定' }, desc: 'Configure core realm gameplay and automizer flags', synonyms: ['settings', 'config', 'preferences'], keys: { angband: '=', silq: 'O', frogcomposband: '=', hengband: '=', nethack: 'O' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'help', group: 'manage', icon: 'question', labels: { en: 'Help & Manual', jp: 'ヘルプ' }, desc: 'Open realm keybindings and reference documentation', synonyms: ['manual', 'guide', 'docs'], keys: { angband: '?', silq: '?', frogcomposband: '?', hengband: '?', nethack: '?' }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'command_menu', group: 'manage', icon: 'menu', labels: { en: 'Command Menu', jp: 'コマンドメニュー' }, desc: 'Open the native terminal command menu overlay', synonyms: ['menu', 'actions', 'palette'], keys: { angband: 'enter', silq: 'm', frogcomposband: 'enter', hengband: 'enter', nethack: '#' }, target: 'menu', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'overland', group: 'info', icon: 'world-map', labels: { en: 'Overland Wilderness Map', jp: '広域マップ' }, desc: 'Survey towns, dungeons, and highways across the realm', synonyms: ['wilderness', 'world', 'overworld'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'quests', group: 'info', icon: 'quest', labels: { en: 'Quests & Bounties', jp: '任務/賞金首' }, desc: 'Review active bounties and assigned dungeon quests', synonyms: ['bounties', 'missions', 'tasks'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'discoveries', group: 'info', icon: 'scroll-knowledge', labels: { en: 'Discoveries', jp: '発見記録' }, desc: 'List identified potions, scrolls, wands, and rings', synonyms: ['discovered', 'identified'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'god', group: 'info', icon: 'pray', labels: { en: 'God & Piety', jp: '信仰と神' }, desc: 'Check divine favor, invocations, and conduct vows', synonyms: ['religion', 'piety', 'deity'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false },
        { id: 'mutations', group: 'info', icon: 'power', labels: { en: 'Mutations & Traits', jp: '突然変異' }, desc: 'Inspect innate mutations, gifts, and intrinsics', synonyms: ['traits', 'innate'], keys: { angband: null, silq: null, frogcomposband: null, hengband: null, nethack: null }, target: 'screen', itemFilter: null, primaryFor: [], needsIdle: true, atomic: false }
    ];

        // Deep freeze command definitions with authoritative 9-realm key overrides
    const REALM_KEY_OVERRIDES = {
        dcss: {
            wield: 'w', takeoff: 'T', drop: 'd', ignore: null, quaff: 'q', read: 'r', eat: 'e',
            aim: 'V', use_staff: 'V', zap: 'V', activate: 'a', use: 'a', play_horn: 'V',
            fire: 'f', throw: 'f', inscribe: '{', uninscribe: '}', refill: null, examine: 'v',
            cast: 'z', browse: 'I', study: 'M', song: null, abilities: 'm', smithing: null, smith: null,
            power: 'a', pet: null, tunnel: null, open: 'O', close: 'c', bash: 'O', spike: null,
            disarm: 'D', alter: '+', exchange: "'", steal: null, rest: '5', pickup: 'g',
            hold: '.', walk: ';', run: '.', search_mode: 's', search: 's', explore: 'o',
            travel: 'G', stairs_up: '<', stairs_down: '>', repeat: '`', count: '0',
            pray: 'p', offer: null, dip: null, chat: null, loot: null, force: null, kick: null,
            engrave: null, id_trap: null, autofight: 'tab',
            inventory: 'i', equipment: 'E', quiver: 'Q', look: 'x', target: 'x', map: 'X',
            locate: '@', char_sheet: '%', knowledge: '\\', messages: 'C-p', save: 'S',
            options: '=', help: '?', command_menu: 'a', overland: null, quests: null,
            discoveries: null, god: '^', mutations: 'A'
        },
        brogue: {
            wield: 'w', takeoff: 'T', drop: 'd', ignore: null, quaff: 'q', read: 'r', eat: 'E',
            aim: 'a', use_staff: 'a', zap: 'a', activate: 'a', use: 'a', play_horn: null,
            fire: 't', throw: 't', inscribe: '{', uninscribe: '}', refill: null, examine: 'x',
            cast: null, browse: null, study: null, song: null, abilities: null, smithing: null, smith: null,
            power: null, pet: null, tunnel: null, open: 'o', close: 'c', bash: null, spike: null,
            disarm: null, alter: null, exchange: null, steal: null, rest: 'z', pickup: 'g',
            hold: '.', walk: ';', run: '.', search_mode: 's', search: 's', explore: 'e',
            travel: '_', stairs_up: '<', stairs_down: '>', repeat: 'n', count: '0',
            pray: null, offer: null, dip: null, chat: null, loot: null, force: null, kick: null,
            engrave: null, id_trap: null, autofight: null,
            inventory: 'i', equipment: '[', quiver: null, look: 'x', target: 'x', map: null,
            locate: 'L', char_sheet: 'C', knowledge: '~', messages: 'C-p', save: 'S',
            options: '=', help: '?', command_menu: 'enter', overland: null, quests: null,
            discoveries: 'D', god: null, mutations: null
        },
        rogue: {
            wield: 'w', takeoff: 'T', drop: 'd', ignore: null, quaff: 'q', read: 'r', eat: 'e',
            aim: 'z', use_staff: 'z', zap: 'z', activate: 'z', use: 'z', play_horn: null,
            fire: 't', throw: 't', inscribe: '{', uninscribe: '}', refill: null, examine: 'I',
            cast: null, browse: null, study: null, song: null, abilities: null, smithing: null, smith: null,
            power: null, pet: null, tunnel: null, open: 'o', close: 'c', bash: null, spike: null,
            disarm: null, alter: null, exchange: null, steal: null, rest: '.', pickup: ',',
            hold: '.', walk: ';', run: '.', search_mode: 's', search: 's', explore: 'Alt+E',
            travel: '_', stairs_up: '<', stairs_down: '>', repeat: 'n', count: '0',
            pray: null, offer: null, dip: null, chat: null, loot: null, force: null, kick: null,
            engrave: null, id_trap: '^', autofight: null,
            inventory: 'i', equipment: 'E', quiver: null, look: ';', target: ';', map: null,
            locate: '@', char_sheet: 'C', knowledge: '\\', messages: 'C-p', save: 'S',
            options: null, help: '?', command_menu: 'enter', overland: null, quests: null,
            discoveries: 'D', god: null, mutations: null
        },
        ryod: {
            wield: 'w', takeoff: 'T', drop: 'd', ignore: null, quaff: 'q', read: 'r', eat: 'E',
            aim: 'a', use_staff: 'a', zap: 'a', activate: 'a', use: 'a', play_horn: 'a',
            fire: 'f', throw: 't', inscribe: '{', uninscribe: '}', refill: null, examine: 'I',
            cast: 'm', browse: 'M', study: 'M', song: 'm', abilities: 'm', smithing: null, smith: '0',
            power: 'm', pet: 'p', tunnel: null, open: 'o', close: 'c', bash: 'o', spike: null,
            disarm: 'D', alter: '+', exchange: 'x', steal: null, rest: '.', pickup: 'g',
            hold: '.', walk: ';', run: '.', search_mode: 's', search: 's', explore: 'Alt+E',
            travel: '_', stairs_up: '<', stairs_down: '>', repeat: 'n', count: '0',
            pray: 'p', offer: null, dip: null, chat: null, loot: null, force: null, kick: null,
            engrave: null, id_trap: null, autofight: null,
            inventory: 'i', equipment: 'e', quiver: 'Q', look: 'x', target: 'x', map: 'M',
            locate: '@', char_sheet: 'C', knowledge: '~', messages: 'C-p', save: 'S',
            options: '=', help: '?', command_menu: 'enter', overland: null, quests: null,
            discoveries: null, god: null, mutations: null
        }
    };

    const COMMANDS = Object.freeze(RAW_COMMANDS.map(c => {
        const k = { ...c.keys };
        if (k.dcss === undefined) k.dcss = (c.id in REALM_KEY_OVERRIDES.dcss) ? REALM_KEY_OVERRIDES.dcss[c.id] : (k.nethack !== undefined ? k.nethack : k.angband);
        if (k.brogue === undefined) k.brogue = (c.id in REALM_KEY_OVERRIDES.brogue) ? REALM_KEY_OVERRIDES.brogue[c.id] : k.angband;
        if (k.rogue === undefined) k.rogue = (c.id in REALM_KEY_OVERRIDES.rogue) ? REALM_KEY_OVERRIDES.rogue[c.id] : (k.nethack !== undefined ? k.nethack : k.angband);
        if (k.ryod === undefined) k.ryod = (c.id in REALM_KEY_OVERRIDES.ryod) ? REALM_KEY_OVERRIDES.ryod[c.id] : k.angband;
        return Object.freeze({ ...c, labels: Object.freeze({ ...c.labels }), synonyms: Object.freeze(c.synonyms.slice()), keys: Object.freeze(k), primaryFor: Object.freeze(c.primaryFor.slice()) });
    }));

    const COMMAND_MAP = new Map(), SYNONYM_MAP = new Map();
    for (const cmd of COMMANDS) {
        COMMAND_MAP.set(cmd.id, cmd);
        for (const syn of cmd.synonyms) if (!SYNONYM_MAP.has(syn)) SYNONYM_MAP.set(syn, cmd);
    }
    const ALIAS_MAP = new Map([['inven', 'inventory'], ['equip', 'equipment'], ['skills', 'abilities'], ['skill', 'abilities'], ['remove', 'takeoff'], ['destroy', 'ignore'], ['sing', 'song']]);
    let runtimeVerbBits = null;
    const runtimeAvailable = new Map();

    function get(idOrSynonym) {
        if (!idOrSynonym || typeof idOrSynonym !== 'string') return null;
        const normalized = idOrSynonym.trim().toLowerCase();
        if (COMMAND_MAP.has(normalized)) return COMMAND_MAP.get(normalized);
        if (ALIAS_MAP.has(normalized)) { const a = ALIAS_MAP.get(normalized); if (COMMAND_MAP.has(a)) return COMMAND_MAP.get(a); }
        return SYNONYM_MAP.has(normalized) ? SYNONYM_MAP.get(normalized) : null;
    }

    function keyFor(id, realm) {
        const cmd = get(id), r = (realm || 'angband').toLowerCase();
        return (cmd && cmd.keys[r] !== undefined) ? cmd.keys[r] : null;
    }

        function fromVanillaKey(vanillaKey, realm) {
        const r = realm || 'angband';
        if (r === 'angband') return vanillaKey;

        // Explicit Sil-Q magic remap: Vanilla 'm' (cast) -> Sil-Q 's' (song)
        if (r === 'silq') {
            if (vanillaKey === 'm') return 's';
            if (vanillaKey === 'v') return 't';
            if (vanillaKey === 'R') return '%';
            if (vanillaKey === 'r') return null;
            if (vanillaKey === 'I') return 'x';
            if (vanillaKey === 'C') return '@';
            if (vanillaKey === '=') return 'O';
            if (vanillaKey === ',') return 'z';
            if (vanillaKey === 'u') return 'a';
            if (vanillaKey === 'U') return 'u';
            if (vanillaKey === 't') return 'r';
        }

        // Preserve any key that is already a native command in this realm (Explicit silq remaps above take precedence)
        const isCartridgeRealm = (r === 'nethack' || r === 'dcss' || r === 'brogue' || r === 'rogue' || r === 'ryod');
        if (COMMANDS.some(c => c.keys[r] === vanillaKey)) {
            return vanillaKey;
        }

        // Search catalog for a command where keys.angband === vanillaKey
        for (const cmd of COMMANDS) {
            if (cmd.keys.angband === vanillaKey) {
                if (cmd.keys[r] !== undefined) {
                    if (cmd.keys[r] === null && isCartridgeRealm) return vanillaKey;
                    return cmd.keys[r];
                }
            }
        }

        return vanillaKey;
    }

    function listForRealm(realm) { const r = realm || 'angband'; return COMMANDS.filter(c => c.keys[r] !== null && c.keys[r] !== undefined); }
    function shadowedByWasd(realm) {
        const r = realm || 'angband', wasdKeys = new Set(['w', 'a', 's', 'd']);
        return COMMANDS.filter(c => c.keys[r] !== null && c.keys[r] !== undefined && wasdKeys.has(c.keys[r]));
    }
    function decodeVerbMask(vm, realm) {
        if (typeof vm !== 'number' || !Number.isFinite(vm) || vm === 0) return [];
        const r = realm || 'angband', bits = runtimeVerbBits || VERB_BITS, result = [];
        for (let i = 0; i < bits.length; i++) {
            if ((vm & (1 << i)) === 0) continue;
            const cmd = get(bits[i] === 'activate' && r === 'silq' ? 'play_horn' : bits[i]);
            if (cmd && cmd.keys[r] !== null && cmd.keys[r] !== undefined) result.push(cmd);
        }
        return result;
    }

        function validVerbsForItem(item, realm, isEquipped) {
        if (!item || typeof item !== 'object') return [];
        const r = realm || 'angband';

        // 1. Authoritative bridge bitmask
        if (typeof item.vm === 'number' && Number.isFinite(item.vm) && item.vm > 0) {
            return decodeVerbMask(item.vm, r);
        }

        // 2. Client-side heuristic fallback
        const name = (item.name || item.dname || item.label || '').toLowerCase();
        const tval = item.tval || item.category || item.kind || item.type || '';
        const equipped = Boolean(isEquipped || item.equipped || (typeof item.slot === 'number' && item.slot >= 0 && item.slot <= 30 && item.slot_name));
        const candidateIds = [];

        const isVanilla = r === 'angband';
        const isGearName = /\b(sword|blade|dagger|rapier|katana|axe|mace|hammer|flail|spear|polearm|halberd|bow|crossbow|sling|shield|armor|armour|mail|plate|helm|crown|cloak|boots|gloves|gauntlet|ring|amulet)\b/.test(name);
        const isFuel = tval === 77 || (isVanilla && tval === 20 && !isGearName) || tval === 'flask' || /\b(flasks?\s+of\s+oil|oil\s+flask)\b/.test(name) || /油つぼ|油のフラスコ/.test(name);
        const isPhial = tval === 39 || tval === 40 || (isVanilla && tval === 19 && !isGearName) || /\b(phial\s+of|galadriel|star\s+of|aril|feanor)\b/.test(name);
        const isPotion = !isFuel && !isPhial && (tval === 75 || tval === 71 || (isVanilla && tval === 26 && !isGearName) || tval === 'potion' || name.includes('potion') || name.includes('draught') || name.includes('elixir') || (name.includes('flask') && !name.includes('oil')));
        const isScroll = tval === 70 || (isVanilla && tval === 25 && !isGearName) || tval === 'scroll' || name.includes('scroll') || name.includes('parchment');
        const isFood = tval === 80 || (isVanilla && (tval === 28 || tval === 29) && !isGearName) || tval === 'food' || name.includes('ration') || name.includes('food') || name.includes('mushroom') || name.includes('bread') || name.includes('wafer') || name.includes('jerky') || name.includes('slime mold') || name.includes('mango');
        const isHorn = tval === 'horn' || name.includes('horn');
        const isWand = tval === 65 || (isVanilla && tval === 23 && !isGearName) || tval === 'wand' || name.includes('wand');
        const isStaff = tval === 55 || (isVanilla && tval === 22 && !isGearName) || tval === 'staff' || name.includes('staff') || name.includes('stave');
        const isRod = tval === 66 || (isVanilla && tval === 24 && !isGearName) || tval === 'rod' || name.includes('rod');
        const isBook = (typeof tval === 'number' && ((tval >= 90 && tval <= 115) || (isVanilla && tval >= 30 && tval <= 34 && !isGearName))) || tval === 'book' || name.includes('book') || name.includes('tome') || name.includes('grimoire') || name.includes('spellbook') || /\[[^\]]+\]/.test(name);
        const isLight = isFuel || isPhial || tval === 39 || tval === 40 || (isVanilla && tval === 19 && !isGearName) || name.includes('lantern') || name.includes('torch') || name.includes('light') || name.includes('lamp');

        if (isHorn && r === 'silq') {
            candidateIds.push('play_horn', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isFuel) {
            candidateIds.push('refill', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isPotion) {
            candidateIds.push('quaff', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isScroll) {
            candidateIds.push('read', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isFood) {
            candidateIds.push('eat', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isWand) {
            candidateIds.push('aim', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isStaff) {
            candidateIds.push('use_staff', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isRod) {
            candidateIds.push('zap', 'throw', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (isBook) {
            candidateIds.push('browse', 'study', 'cast', 'drop', 'inscribe', 'ignore', 'examine');
        } else if (equipped) {
            candidateIds.push('takeoff', 'inscribe', 'examine');
            if (item.activate || item.artifact || isPhial || name.includes('ring') || name.includes('amulet')) {
                candidateIds.push('activate');
            }
        } else {
            candidateIds.push('wield', 'drop', 'throw', 'inscribe', 'ignore', 'examine');
            if (item.activate || item.artifact || isPhial) {
                candidateIds.push('activate');
            }
        }

        if (isLight && !candidateIds.includes('refill')) {
            candidateIds.push('refill');
        }

        const seen = new Set();
        const results = [];
        for (const cid of candidateIds) {
            if (seen.has(cid)) continue;
            seen.add(cid);
            const cmd = get(cid);
            if (cmd && cmd.keys[r] !== null && cmd.keys[r] !== undefined) {
                results.push(cmd);
            }
        }

        return results;
    }

        function evaluateActionAvailability(id, frame, realm, context) {
        const cmd = get(id);
        const r = (realm || (frame && frame.realm) || 'angband').toLowerCase();
        if (!cmd || cmd.keys[r] === null || cmd.keys[r] === undefined) {
            return { supported: false, available: false, suggested: false, badge: '', itemSample: null };
        }
        if (runtimeAvailable.has(cmd.id) && !runtimeAvailable.get(cmd.id)) {
            return { supported: true, available: false, suggested: false, badge: '', itemSample: null };
        }
        if (!frame || frame.phase !== 'play') {
            return { supported: true, available: true, suggested: false, badge: '', itemSample: null };
        }

        const p = frame.player || {};
        const inv = Array.isArray(frame.inventory) ? frame.inventory : (Array.isArray(p.inventory) ? p.inventory : []);
        const eq = Array.isArray(frame.equipment) ? frame.equipment : (Array.isArray(p.equipment) ? p.equipment : []);
        const allItems = inv.concat(eq);

        const matchVerbOnItem = (it, verbId, isEq) => {
            const verbs = validVerbsForItem(it, r, isEq);
            return verbs.some(v => v.id === verbId);
        };
        const findMatchingItems = (verbId, source) => {
            if (source === 'inv') return inv.filter(it => matchVerbOnItem(it, verbId, false));
            if (source === 'eq') return eq.filter(it => matchVerbOnItem(it, verbId, true));
            return inv.filter(it => matchVerbOnItem(it, verbId, false)).concat(eq.filter(it => matchVerbOnItem(it, verbId, true)));
        };

        let available = true;
        let suggested = false;
        let badge = '';
        let itemSample = null;

        const pClass = (p.class || '').toLowerCase();
        const studyCount = typeof p.study_spells === 'number' ? p.study_spells : (typeof p.study === 'number' ? p.study : (typeof p.newSpells === 'number' ? p.newSpells : (typeof p.new_spells === 'number' ? p.new_spells : 0)));
        const canStudyNow = Boolean(studyCount > 0 || p.canStudy || p.studyState === 'can_study' || (Array.isArray(p.statuses) && p.statuses.some(s => /study/i.test(String(s && s.name ? s.name : s)))) || (context && context.canStudyNow));
        const isHungry = Boolean(
            (typeof p.food === 'number' && p.food > 0 && p.food < 1500) ||
            (typeof p.food === 'string' && /hungry|weak|faint|starv/i.test(p.food)) ||
            (typeof p.hunger === 'string' && /hungry|weak|faint|starv/i.test(p.hunger)) ||
            (Array.isArray(p.status) && p.status.some(s => /hungry|weak|faint|starv/i.test(String(s)))) ||
            (Array.isArray(p.statuses) && p.statuses.some(s => /hungry|weak|faint|starv/i.test(String(s && s.name ? s.name : s)))) ||
            (context && context.isHungry)
        );
        const maxHp = Number(p.hp_max ?? p.mhp ?? 0);
        const maxSp = Number(p.sp_max ?? p.msp ?? p.max_sp ?? 0);

        switch (cmd.id) {
            case 'quaff':
            case 'read':
            case 'eat':
            case 'aim':
            case 'use_staff':
            case 'zap':
            case 'play_horn':
            case 'wield':
            case 'refill': {
                const matches = cmd.id === 'refill' ? findMatchingItems(cmd.id, 'all') : findMatchingItems(cmd.id, 'inv');
                available = matches.length > 0;
                itemSample = matches[0] || null;
                if (available) {
                    const totalQty = matches.reduce((sum, it) => sum + (typeof it.qty === 'number' ? it.qty : 1), 0);
                    badge = totalQty > 1 ? `×${totalQty}` : '';
                }
                if (cmd.id === 'eat' && available && isHungry) {
                    suggested = true;
                    badge = '✦ Hungry';
                }
                if (cmd.id === 'quaff' && available && typeof p.hp === 'number' && maxHp > 0 && (p.hp / maxHp) <= 0.45) {
                    suggested = true;
                }
                if (cmd.id === 'refill' && available) {
                    const fuelTurns = typeof p.light_fuel === 'number' ? p.light_fuel : 0;
                    if (fuelTurns > 0 && fuelTurns <= 500) {
                        suggested = true;
                        badge = '✦ Low Fuel';
                    }
                }
                break;
            }
            case 'takeoff': {
                const matches = eq.filter(it => it && (it.name || it.dname || it.label));
                available = matches.length > 0;
                itemSample = matches[0] || null;
                break;
            }
            case 'activate': {
                const matches = findMatchingItems('activate', 'all');
                available = matches.length > 0;
                itemSample = matches[0] || null;
                break;
            }
            case 'use': {
                const usableVerbs = ['quaff', 'read', 'eat', 'aim', 'use_staff', 'zap', 'activate', 'play_horn'];
                const matches = allItems.filter((it, idx) => {
                    const isEq = idx >= inv.length;
                    const verbs = validVerbsForItem(it, r, isEq);
                    return verbs.some(v => usableVerbs.includes(v.id));
                });
                available = matches.length > 0;
                itemSample = matches[0] || null;
                break;
            }
            case 'drop':
            case 'ignore':
            case 'inscribe':
            case 'uninscribe':
            case 'examine':
            case 'throw': {
                const matches = inv.length > 0 ? inv : eq.filter(it => it && (it.name || it.dname || it.label));
                available = matches.length > 0;
                itemSample = matches[0] || null;
                break;
            }
            case 'fire': {
                const isAng426 = (r === 'angband');
                const hasBow = eq.some(it => {
                    if (!it) return false;
                    const nm = (it.name || it.dname || it.label || '').toLowerCase();
                    return it.tval === (isAng426 ? 5 : 19) || nm.includes('bow') || nm.includes('sling') || nm.includes('crossbow') || (typeof it.vm === 'number' && (it.vm & (1 << 7)) !== 0);
                });
                const hasAmmo = inv.some(it => {
                    if (!it) return false;
                    const nm = (it.name || it.dname || it.label || '').toLowerCase();
                    const ammoTv = isAng426 ? (it.tval === 2 || it.tval === 3 || it.tval === 4) : (it.tval === 16 || it.tval === 17 || it.tval === 18);
                    return ammoTv || nm.includes('arrow') || nm.includes('bolt') || nm.includes('shot') || nm.includes('pebble') || (typeof it.vm === 'number' && (it.vm & (1 << 7)) !== 0);
                });
                available = Boolean(hasBow || hasAmmo || (context && context.hasRanged));
                break;
            }
            case 'browse': {
                const books = findMatchingItems('browse', 'inv');
                available = books.length > 0;
                itemSample = books[0] || null;
                break;
            }
            case 'study': {
                const books = findMatchingItems('study', 'inv');
                available = books.length > 0 || canStudyNow;
                itemSample = books[0] || null;
                if (available && canStudyNow) {
                    suggested = true;
                    badge = studyCount > 0 ? `✦ ${studyCount} Ready` : '✦ Study Ready';
                }
                break;
            }
            case 'cast': {
                const books = findMatchingItems('cast', 'inv');
                const isIntrinsicCaster = /mindcrafter|psion|warlock|berserker|mirror|blue[-\s]?mage|imitator|bard|monk|mystic|wild[-\s]?talent|possessor|red[-\s]?mage|samurai|ninja|force[-\s]?trainer|超能力|鏡使い|ものまね|吟遊詩人|修行僧|練気|赤魔道|侍|忍者/i.test(pClass);
                available = books.length > 0 || isIntrinsicCaster || ((r === 'nethack' || r === 'dcss' || r === 'ryod') && maxSp > 0) || (maxSp > 0 && books.length > 0);
                itemSample = books[0] || null;
                break;
            }
            case 'song': {
                available = r === 'silq' || r === 'ryod';
                break;
            }
            case 'smithing': {
                available = r === 'silq' && Boolean((context && context.onForge) || true);
                if (context && context.onForge) {
                    suggested = true;
                    badge = '✦ Forge Here';
                }
                break;
            }
            case 'pickup': {
                const hasFloorItem = Boolean((context && context.hasFloorItem) || (Array.isArray(frame.floor) && frame.floor.length > 0) || (frame.ui && frame.ui.floorItems && frame.ui.floorItems.length > 0));
                available = hasFloorItem || inv.length >= 0;
                if (context && context.hasFloorItem !== undefined) {
                    available = Boolean(context.hasFloorItem);
                }
                if (hasFloorItem) {
                    suggested = true;
                    badge = '✦ On Floor';
                }
                break;
            }
            case 'open': {
                if (context && context.hasClosedDoorOrChest !== undefined) {
                    available = Boolean(context.hasClosedDoorOrChest);
                    if (available) suggested = true;
                }
                break;
            }
            case 'rest': {
                if (typeof p.hp === 'number' && maxHp > 0 && (p.hp / maxHp) < 0.75 && !(context && context.hasAdjacentMonster)) {
                    suggested = true;
                }
                break;
            }
            default:
                available = true;
                break;
        }

        return { supported: true, available, suggested, badge, itemSample };
    }

    function ingestBridgeCommands(msg) {
        if (!msg || typeof msg !== 'object') return false;
        if (Array.isArray(msg.verbBits)) runtimeVerbBits = Object.freeze(msg.verbBits.slice());
        if (Array.isArray(msg.groups)) {
            for (const grp of msg.groups) {
                for (const c of (grp && Array.isArray(grp.cmds) ? grp.cmds : [])) {
                    if (c && c.id && c.available !== undefined) runtimeAvailable.set(c.id, Boolean(c.available));
                }
            }
        }
        return true;
    }
    function isAvailable(id) {
        const cmd = get(id);
        return cmd ? (runtimeAvailable.has(cmd.id) ? runtimeAvailable.get(cmd.id) : true) : false;
    }
    return Object.freeze({ VERB_BITS, COMMANDS, get, keyFor, getKey: keyFor, fromVanillaKey, listForRealm, shadowedByWasd, decodeVerbMask, validVerbsForItem, evaluateActionAvailability, ingestBridgeCommands, isAvailable });
});
