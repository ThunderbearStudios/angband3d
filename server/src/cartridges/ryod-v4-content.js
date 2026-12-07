/**
 * server/src/cartridges/ryod-v4-content.js
 *
 * RYOD 4.0 ("The Chimera Architect") Curated Data Catalog:
 * - 30 Chimera Aspect Boons (5 per tag across 6 elemental/martial tags)
 * - 8 Chimera Duo Synergies
 * - 6 Devil Pacts (Heat multipliers + curses/rewards)
 * - 4 Mithril Anvil Forge Brands
 * - 16 Real Xom Chaos Pranks
 * - 8 Set-Piece Tactical Micro-Vaults (including Choice Pedestal, Wyrm Hoard, Devil Pact Chapel)
 * - 8 Mastery Trophies
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.RyodV4Content = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const CHIMERA_BOONS = [
        // Wildfire (5)
        { id: 'oil_blades', name: 'Oil-Coated Blades', tag: 'wildfire', desc: 'Melee hits coat foes in flammable oil (+3 fire dmg on ignited targets).' },
        { id: 'cinder_wake', name: 'Cinder Wake', tag: 'wildfire', desc: 'Stepping leaves brief embers behind you that ignite oil & gas vents.' },
        { id: 'pyre_detonation', name: 'Pyre Detonation', tag: 'wildfire', desc: 'Slaying burning foes triggers a 3x3 wildfire blast (14 dmg).' },
        { id: 'hearth_ward', name: 'Hearth Ward', tag: 'wildfire', desc: 'Immune to your own wildfire & caustic gas; +25% fire damage.' },
        { id: 'napalm_breath', name: 'Napalm Surge', tag: 'wildfire', desc: 'Active [m] powers & wands ignite tiles in a radius-1 wildfire bloom.' },

        // Frost (5)
        { id: 'rimed_edge', name: 'Rimed Edge', tag: 'frost', desc: 'Strikes chill foes (-20 speed, +3 cold dmg) and freeze shallow water.' },
        { id: 'glacial_shatter', name: 'Glacial Shatter', tag: 'frost', desc: 'Striking chilled foes deals +45% bonus shatter damage.' },
        { id: 'cryo_step', name: 'Cryo-Step', tag: 'frost', desc: 'Freeze adjacent water into skid-ice and gain +10% dodge on icy tiles.' },
        { id: 'hoarfrost_aegis', name: 'Hoarfrost Aegis', tag: 'frost', desc: '+4 Armor Class and attackers are chilled on contact.' },
        { id: 'absolute_zero', name: 'Absolute Zero', tag: 'frost', desc: 'AoE powers freeze all visible foes in place for 1 turn.' },

        // Storm (5)
        { id: 'arc_conductor', name: 'Arc Conductor', tag: 'storm', desc: 'Attacks arc 8 lightning damage across wet or metallic foes.' },
        { id: 'blink_thunder', name: 'Blink-Lightning', tag: 'storm', desc: 'Phase/blink and shadow steps erupt with 16 AoE lightning on arrival.' },
        { id: 'static_charge', name: 'Static Overload', tag: 'storm', desc: 'Every 3rd turn your next melee or power gains +10 lightning burst.' },
        { id: 'tempest_gale', name: 'Tempest Gale', tag: 'storm', desc: 'Ranged & bolt powers shove hit targets 1 tile backward.' },
        { id: 'magnet_core', name: 'Magnet Core', tag: 'storm', desc: '+2 Power restored whenever you trigger an elemental chain reaction.' },

        // Blood (5)
        { id: 'sanguine_edge', name: 'Sanguine Edge', tag: 'blood', desc: 'Melee strikes drain +3 HP (+5 HP vs bleeding foes).' },
        { id: 'blood_frenzy', name: 'Blood Frenzy', tag: 'blood', desc: 'Below 50% HP, gain +35% attack damage and +15 speed.' },
        { id: 'hemorrhage', name: 'Hemorrhage', tag: 'blood', desc: 'Attacks inflict 4 turns of bleeding (4 dmg/turn).' },
        { id: 'crimson_tithe', name: 'Crimson Tithe', tag: 'blood', desc: 'Kills restore +6 HP and +2 Power.' },
        { id: 'undying_pulse', name: 'Undying Pulse', tag: 'blood', desc: 'Once per run, lethal damage instead restores 50% HP in a blood nova.' },

        // Shadow (5)
        { id: 'ambush_fang', name: 'Ambush Fang', tag: 'shadow', desc: 'First strike against unaware, sleeping, or silenced foes deals +60% dmg.' },
        { id: 'phase_riposte', name: 'Phase Riposte', tag: 'shadow', desc: 'After dodging or blinking, your next strike is an automatic crit.' },
        { id: 'corpse_mist', name: 'Corpse Mist', tag: 'shadow', desc: 'Slain foes dissolve into confusion gas that disorients nearby enemies.' },
        { id: 'night_stalker', name: 'Night Stalker', tag: 'shadow', desc: '+25% melee & ranged dmg in unlit rooms or during Stygian Darkness.' },
        { id: 'void_siphon', name: 'Void Siphon', tag: 'shadow', desc: 'Silenced or confused foes take +40% dmg and grant +3 PW when slain.' },

        // Steel (5)
        { id: 'titan_shove', name: 'Titan Shove', tag: 'steel', desc: 'Melee hits knock enemies back 1 tile; wall slams deal bonus trauma.' },
        { id: 'whirlwind_cleave', name: 'Whirlwind Cleave', tag: 'steel', desc: 'Melee attacks cleave 50% weapon damage to all adjacent hostiles.' },
        { id: 'parry_master', name: 'Parry Master', tag: 'steel', desc: '25% chance to parry incoming melee hits and counter for 8 dmg.' },
        { id: 'juggernaut_plate', name: 'Juggernaut Plate', tag: 'steel', desc: '+5 Armor Class and knockback resistance.' },
        { id: 'executioner_edge', name: 'Executioner Edge', tag: 'steel', desc: 'Foes below 35% HP suffer +55% bonus weapon damage.' }
    ];

    const DUO_SYNERGIES = [
        { id: 'boiling_blood', name: 'Boiling Blood', tags: ['wildfire', 'blood'], desc: 'Every burning monster heals you +3 HP per turn.' },
        { id: 'thermal_shock', name: 'Thermal Shock', tags: ['wildfire', 'frost'], desc: 'Mixing Fire & Frost on a foe triggers a 22-dmg Steam Shatter blast.' },
        { id: 'storm_surge', name: 'Storm Surge', tags: ['storm', 'frost'], desc: 'Lightning hits on chilled or wet foes chain twice as far & stun.' },
        { id: 'plasma_arc', name: 'Plasma Arc', tags: ['wildfire', 'storm'], desc: 'Fire & lightning explosions leave electrified oil clouds.' },
        { id: 'crimson_eclipse', name: 'Crimson Eclipse', tags: ['blood', 'shadow'], desc: 'Bleeding foes take +35% crit damage and fuel Bloodlust twice as fast.' },
        { id: 'iron_cyclone', name: 'Iron Cyclone', tags: ['steel', 'storm'], desc: 'Shoving a foe into a wall emits a 14-dmg thunder shockwave.' },
        { id: 'ash_reaper', name: 'Ash Reaper', tags: ['wildfire', 'shadow'], desc: 'Kills inside wildfire or gas restore +5 PW and reset stealth.' },
        { id: 'obsidian_bulwark', name: 'Obsidian Bulwark', tags: ['steel', 'frost'], desc: 'Parried attackers are frozen solid for 1 turn.' }
    ];

    const DEVIL_PACTS = [
        { id: 'iron_stairs', name: 'Iron-Sealed Descent', heat: 2, curseDesc: 'Down stairs stay sealed until 60% of floor foes (or floor boss) fall.', rewardDesc: '+25% Score & +15% Rare Loot' },
        { id: 'blood_tithe', name: 'Pact of the Crimson Gate', heat: 2, curseDesc: 'Descending a floor costs 15% current HP.', rewardDesc: '+25% Melee & Power Damage' },
        { id: 'apex_bosses', name: 'Crown of Tyrants', heat: 2, curseDesc: 'Bosses gain +35% HP and faster phase telegraphs.', rewardDesc: 'Guaranteed Bonus Boon + Relic Drop' },
        { id: 'rival_hunter', name: 'Hunter\'s Mark', heat: 1, curseDesc: 'A Rival Adventurer stalks every Act II+ floor.', rewardDesc: 'Rival carries +80g & rare scrolls' },
        { id: 'shrouded_delve', name: 'Veil of Cinders', heat: 1, curseDesc: 'Torch sightline shrinks by 1 tile.', rewardDesc: '+30% Ambush Critical Chance' },
        { id: 'volatile_alchemy', name: 'Volatile Alchemy', heat: 2, curseDesc: 'Potions, scrolls, and wands begin unidentified.', rewardDesc: 'All potion & wand effects +30% stronger' }
    ];

    const ANVIL_BRANDS = [
        { id: 'flame', label: '🔥 Temper of Flame', brand: 'flame', suffix: 'of Flame', desc: '+2 Enchant, ignites oil/gas & cauterizes hydras/trolls.' },
        { id: 'frost', label: '❄️ Temper of Frost', brand: 'frost', suffix: 'of Frost', desc: '+2 Enchant, chills foes (-20 speed) & freezes water.' },
        { id: 'lightning', label: '⚡ Temper of Lightning', brand: 'lightning', suffix: 'of Lightning', desc: '+2 Enchant, arcs across wet tiles & constructs.' },
        { id: 'impact', label: '🔨 Temper of Impact', brand: 'impact', suffix: 'of Impact', desc: '+2 Enchant, heavy blows shove enemies 1-2 tiles.' }
    ];

    const XOM_PRANKS = [
        { id: 'confetti_heal', name: 'Gilded Confetti', desc: 'Healing shimmer +15 HP & 18 gold coins rain down.' },
        { id: 'polymorph_foes', name: 'Chaotic Polymorph', desc: 'Random visible foes transform into harmless vermin or angry terrors!' },
        { id: 'swap_vault', name: 'Spatial Swap', desc: 'Xom swaps you directly into a random chamber with a surprise scroll!' },
        { id: 'chaos_fireworks', name: 'Fireworks Display', desc: 'Ignites wild fireballs across random visible enemies!' },
        { id: 'boon_gift', name: 'Whim of Genius', desc: 'Xom grants you an unowned Chimera Boon on a silver platter!' },
        { id: 'gold_shower', name: 'Midas Mischief', desc: 'Turns floor tiles around you into glittering gold piles.' },
        { id: 'curse_shuffle', name: 'Polka-Dot Curse', desc: 'Randomizes beatitude on an unequipped item while enchanting your weapon +1!' },
        { id: 'clone_ally', name: 'Shadow Doppelganger', desc: 'Summons a loyal shadow ally to confuse your enemies.' },
        { id: 'gas_party', name: 'Laughing Gas', desc: 'Fills nearby tiles with confusion gas while granting you clarity.' },
        { id: 'haste_frenzy', name: 'Hyperdrive', desc: 'Hasts BOTH you and nearby monsters for 15 turns!' },
        { id: 'drain_swap', name: 'Vitality Roulette', desc: 'Swaps a slice of HP for full Power/Mana!' },
        { id: 'teleport_foes', name: 'Musical Chairs', desc: 'Scatters every visible monster to random corners of the floor.' },
        { id: 'frost_ring', name: 'Flash Freeze', desc: 'Freezes water & chills every monster in line of sight.' },
        { id: 'bounty_tag', name: 'Wanted Poster', desc: 'Slaps a lucrative [WANTED] bounty onto the toughest visible foe!' },
        { id: 'anvil_drop', name: 'Pocket Anvil', desc: 'Drops a miniature Mithril Anvil or Enchant Scroll right at your feet!' },
        { id: 'eldritch_roast', name: 'The Cosmic Chuckle', desc: 'Xom whispers a terrible pun, restoring 8 HP & 8 PW.' }
    ];

    // FEAT codes mirrored from cartridge-core.js:
    // 1:FLOOR, 2:CLOSED_DOOR, 3:OPEN_DOOR, 21:WALL, 23:LAVA, 28:WATER, 41:CHASM,
    // 43:ALTAR, 44:FOUNTAIN, 45:TRAP, 46:ANVIL, 47:CAGE, 48:GAS_VENT, 49:RUNE_VAULT
    const VAULT_TEMPLATES_V4 = [
        { id: 'mithril_forge', name: 'Mithril Forge', w: 5, h: 5, layout: ['#####', '#..G#', '#.A.#', '#...#', '##+##'], featMap: { 'A': 46, 'G': 48, '#': 21, '.': 1, '+': 3 } },
        { id: 'pantheon_shrine', name: 'Pantheon Reliquary', w: 5, h: 5, layout: ['#####', '#.F.#', '#._.#', '#...#', '##+##'], featMap: { '_': 43, 'F': 44, '#': 21, '.': 1, '+': 3 } },
        { id: 'caged_menagerie', name: 'Caged Menagerie', w: 5, h: 5, layout: ['#####', '#.C.#', '#...#', '#.C.#', '##+##'], featMap: { 'C': 47, '#': 21, '.': 1, '+': 3 } },
        { id: 'caustic_crucible', name: 'Caustic Crucible', w: 5, h: 5, layout: ['#####', '#G.G#', '#.~.#', '#G.G#', '##+##'], featMap: { 'G': 48, '~': 28, '#': 21, '.': 1, '+': 3 } },
        { id: 'choice_pedestal', name: 'Choice Pedestal Vault', w: 7, h: 5, isChoiceVault: true, layout: ['#######', '#R.R.R#', '#.....#', '#.....#', '###+###'], featMap: { 'R': 49, '#': 21, '.': 1, '+': 2 } },
        { id: 'wyrm_hoard', name: 'Alarm Wyrm Hoard', w: 7, h: 5, isWyrmHoard: true, layout: ['#######', '#^...^#', '#..D..#', '#$...$#', '###+###'], featMap: { 'D': 1, '^': 45, '$': 1, '#': 21, '.': 1, '+': 3 } },
        { id: 'pact_chapel', name: 'Devil Pact Chapel', w: 5, h: 5, isPactChapel: true, layout: ['#####', '#~.~#', '#.P.#', '#...#', '##+##'], featMap: { 'P': 43, '~': 23, '#': 21, '.': 1, '+': 3 } },
        { id: 'clockwork_treasury', name: 'Clockwork Treasury', w: 5, h: 5, isTreasury: true, layout: ['#####', '#$^$#', '#.R.#', '#...#', '##+##'], featMap: { 'R': 49, '^': 45, '$': 1, '#': 21, '.': 1, '+': 2 } }
    ];

    const TROPHY_DEFS = [
        { id: 'alchemist', name: 'Mad Alchemist', icon: '🧪', desc: 'Detonate 3+ elemental chain reactions in a single run.' },
        { id: 'wyrm_king', name: 'Hoard Sovereign', icon: '🐉', desc: 'Win a RYOD run as a Playable Monster Avatar.' },
        { id: 'xom_favorite', name: 'Xom\'s Plaything', icon: '🎲', desc: 'Survive 3+ Xom Chaos Pranks in one delve.' },
        { id: 'flawless_slayer', name: 'Untouchable Duelist', icon: '⚔️', desc: 'Defeat an Act Boss or Nemesis without taking damage.' },
        { id: 'relic_escapee', name: 'Yendor\'s Courier', icon: '🏆', desc: 'Escape alive with the Goal Relic in Ascension or Relic Ascent.' },
        { id: 'chemistry_master', name: 'Master of Elements', icon: '🌋', desc: 'Slay foes with Fire, Frost, Lightning, or Chasm knockback.' },
        { id: 'chimera_synergist', name: 'Chimera Synergist', icon: '✨', desc: 'Unlock a Chimera Duo Synergy mid-run.' },
        { id: 'pact_bearer', name: 'Pact-Sworn Champion', icon: '🔥', desc: 'Win a run with Pact Heat >= 3.' }
    ];

    return {
        CHIMERA_BOONS,
        DUO_SYNERGIES,
        DEVIL_PACTS,
        ANVIL_BRANDS,
        XOM_PRANKS,
        VAULT_TEMPLATES_V4,
        TROPHY_DEFS
    };
});
