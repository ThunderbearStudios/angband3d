/**
 * ryod-story-bibles.js — RYOD 5.0 Campaign Story Bible Schema, 6 Flagship Modules,
 * Procedural Story Bible Generator & Personalized Epilogue Composer.
 *
 * Lives in ryod-forge.min.js + server/src/ryod-routes.js (0 bytes in boot/game/worker).
 * Contract: Pure UMD module, strict HTML-tag stripping / XSS sanitization.
 */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.RyodStoryBibles = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function cleanStr(val, fallback, maxLen) {
        const s = String(val == null ? '' : val)
            .replace(/[<>]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!s) return String(fallback || '').slice(0, maxLen || 200);
        return s.slice(0, maxLen || 200);
    }

    function makeAct(act, title, subtitle, omen, guardianName, guardianIntro, guardianEpitaph) {
        return { act, title, subtitle, omen, guardianName, guardianIntro, guardianEpitaph };
    }

    function makeDilemma(id, title, vignette, choices) {
        return { id, title, vignette, choices };
    }

    const FLAGSHIP_STORY_MODULES = Object.freeze([
        {
            id: 'ashes_first_covenant',
            title: 'Ashes of the First Covenant',
            tagline: 'High-myth obsidian siege against an oath-shattering preceptor.',
            badge: 'Obsidian Cathedral • High Myth',
            blueprintOverrides: {
                archetypeId: 'obsidian_covenant',
                biome: 'obsidian',
                mapLayout: 'cathedral',
                storyArc: 'shattered_covenant',
                bestiary: 'demon_legion',
                heroOrigin: 'arch_lich',
                powerDiscipline: 'piety',
                victoryMode: 'boss_kill',
                goalDepth: 10,
                mutatorId: 'balanced',
                hasTown: true,
                mithrilSmithing: true,
                pantheonAltars: true
            },
            storyBible: {
                moduleId: 'ashes_first_covenant',
                title: 'Ashes of the First Covenant',
                subtitle: 'Seven Seals Shattered Beneath Basalt Spires',
                premise: 'When Preceptor Malakor snapped the Seven Choir-Chains beneath the Sanctuary, every oathbound flame in the mountain turned to cinders.',
                prologue: 'The bells of the upper bastion hang cracked in cold iron. Below the Sanctuary stones, Malakor is recasting the Astral Reliquary into an engine of unbroken twilight.',
                lorekeeper: {
                    name: 'Vaelen the Blind Archivist',
                    title: 'Keeper of the Scars of the First Age',
                    tradition: 'westmarch',
                    tone: 'Solemn elder-days chronicler of broken vows, bell-tolls, and steadfast valor',
                    edgeVoiceHint: 'en-GB-ThomasNeural'
                },
                relic: {
                    name: 'Astral Reliquary of the First Covenant',
                    lore: 'Forged from star-silver to bind light and oath together across mortal reigns.'
                },
                townCast: {
                    elder: {
                        name: 'Archivist Vaelen',
                        roleTitle: 'Blind Keeper of the First Seal',
                        linesByAct: [
                            'Malakor dragged the Covenant Chains beneath the basalt crypts. Seek three carved lore steles to pierce his true-name ward.',
                            'The First Seal still smokes where Warden Kaelor fell. Steel alone is half a victory; gather the mountain inscriptions.',
                            'Bell-echoes travel upward through the Ashen Choir. Someone down below still remembers how to call your name.',
                            'Only the Gate of the Oathbreaker remains between you and the core. Beware who awaits you beside the threshold.',
                            'Stand fast at the Covenant Heart. Speak his true name if you learned it, and the obsidian ward will crack.'
                        ],
                        avatarReactions: {
                            lich: 'Cold bone walking back to settle an old preceptor’s debt — ironic even for this mountain.',
                            dragon: 'Dragon-fire inside a chapel of ash! Guard your hoard, wyrm, for Malakor covets bright things.',
                            vampire_scion: 'Even blood-sworn nobles answer when the covenant bell tolls.',
                            golem: 'Old iron remembers the anvil longer than mortal kings remember their vows.'
                        }
                    },
                    quartermaster: {
                        name: 'Quartermaster Berek',
                        roleTitle: 'Custodian of Ember Rations',
                        greeting: 'Every lantern wick in Sanctuary cost two men on the stair. Spend coin wisely.',
                        pactLine: 'I see the infernal brands upon your ribs. Keep the potions close.'
                    },
                    smith: {
                        name: 'Orin Hammerhand',
                        roleTitle: 'Anvil-Warden of Nogrod-Line',
                        greeting: 'Bring honest steel or bone to my hearth; I will harden it once for each Act you survive.',
                        temperLine: 'White sparks sing cleanly along the edge! That weapon carries First Age bite now.'
                    },
                    seer: {
                        name: 'Sibyl Maren',
                        roleTitle: 'Oracle of the Cinder Basin',
                        omenByAct: [
                            'A veiled blade walks the upper flagstones — friend or thief, you will name them in the dark.',
                            'Oil pools gather beneath the Choir pews; one spark can turn a skirmish into judgement.',
                            'Malakor whispers through every fallen sentinel. Three stone inscriptions hold the syllables he fears.',
                            'The Gate of the Oathbreaker opens beside an older remorse. Mercy and ambition look alike at forty fathoms.',
                            'The final sanctum waits. Light, oath, and shadow converge upon one throne.'
                        ],
                        hintTemplate: 'In the cinder-smoke I read a lost tablet'
                    }
                },
                rival: {
                    name: 'Seren Ashveil',
                    title: 'Oath-Hunter of the Silver Vigil',
                    motive: 'Sworn to burn the Reliquary rather than let another preceptor claim it.',
                    greeting: 'Hold your lantern low, delver. We tread the same ruin with different vows.',
                    allyLine: 'Your steel rings truer than rumor claimed. I will watch your flank toward the deeper seals.',
                    tradeLine: 'Clean silver, fair exchange — waste not a draught in the dark ahead.',
                    spareLine: 'You stayed your hand when my guard broke. A Vigil debt is never chalked in sand.',
                    betrayLine: 'Then draw steel beneath the Choir vaults and see whose vow endures!',
                    act4AllyShout: 'Hold the breach! Seren Ashveil keeps the Silver Vigil debt!',
                    act4AmbushTaunt: 'Did you think I left the lower seals empty, betrayer? Now settle your ledger!',
                    cacheNote: 'Left you a sealed draught & oil beside the archway. Don’t waste either on Malakor’s thralls. — Seren'
                },
                acts: [
                    makeAct('I', 'The Broken Threshold', 'Choir-bells hang silent above warm ash.', 'Smoke rises cleanly up the western stairwell.', 'Gate Captain Hael', 'Stand and be judged!', 'His iron key clatters across the threshold.'),
                    makeAct('II', 'The First Seal Falls', 'Shattered chain-links line the cathedral nave.', 'Iron chains rattle deeper inside the nave.', 'Warden Kaelor', 'None pass the outer seal unburned!', 'Kaelor’s blackened breastplate splits in two.'),
                    makeAct('III', 'The Ashen Choir', 'Inverted litanies echo across soot-stained transepts.', 'Distant bronze censers chime out of rhythm.', 'Inquisitor Vane', 'Confess your frailty to the ash!', 'Silence swallows Vane’s ragged whisper.'),
                    makeAct('IV', 'Gate of the Oathbreaker', 'Molten basalt glows beside blackened pillars.', 'Heat shimmers across the threshold flagstones.', 'Dread-Knight Morvath', 'Kneel before the Seventh Chain!', 'Morvath’s helm fractures into cinders.'),
                    makeAct('V', 'Throne of the Shattered Covenant', 'Star-silver shards orbit the sunken altar.', 'Preceptor Malakor watches from the high dais.', 'Preceptor Malakor', 'The Covenant was weak — I forged eternity from ash!', 'The Reliquary sings clear again as twilight breaks.')
                ],
                loreTablets: [
                    { id: 'covenant_1', title: 'Inscription of the Bell-Foundry', text: 'Before his fall, Malakor cast seven bronze bells to silence any herald speaking his birth-name aloud.', clue: 'He erased his mortal name from the cathedral rolls.' },
                    { id: 'covenant_2', title: 'Ledger of the Oil-Cellars', text: 'Choir-oil was poured into the lower nave trenches to drown rebellious novices in consecrated flame.', clue: 'Oil slicks throughout the nave ignite at a single spark.' },
                    { id: 'covenant_3', title: 'Seal of the Torn Stole', text: 'Recorded in charcoal: Malakor was baptized "Tharion of the Unburnt Wick" before breaking the Seventh Seal.', clue: 'Syllable I: THARION.' },
                    { id: 'covenant_4', title: 'Watchman’s Chalk Tally', text: 'Kaelor and Vane took oaths never to read the reliquary reverse-script, fearing the ward’s collapse.', clue: 'Syllable II: OF-ASHEN-VOW.' },
                    { id: 'covenant_5', title: 'Fragment of Star-Silver', text: 'Whoever utters "Tharion" beneath the Vault Dome unbinds the Phase Ward around his heart.', clue: 'True Name complete: THARION OF ASHEN VOW.' },
                    { id: 'covenant_6', title: 'Last Prayer of the Vigil', text: 'Should an adventurer reach the Throne, remember: the Covenant was meant to shelter, not rule.', clue: 'Light answers defiance.' }
                ],
                nemesis: {
                    name: 'Preceptor Malakor',
                    title: 'The Oathbreaker',
                    origin: 'Disgraced High Preceptor of the First Sanctuary',
                    trueName: 'Tharion of Ashen Vow',
                    weaknessKey: 'shatter_ward',
                    weaknessDesc: 'Speaking his erased mortal name unravels his Seventh-Seal barrier and staggers him.',
                    whispers: [
                        'My outer warden falls — yet the chain still turns around your ribs, little spark.',
                        'Vane sang my litany well. Come witness how stone burns when faith rots!',
                        'Morvath was merely an iron hinge. Step into the Covenant Core and meet your maker.'
                    ],
                    phase2Taunt: 'You break only the outer shell — let the Seventh Seal consume you!',
                    phase3Taunt: 'Enough! If twilight falls, you fall beneath the Reliquary with me!',
                    trueNameStaggerLine: 'Malakor reels as ancient ash scatters off his shield: "No — none living remember that name!"'
                },
                shrineDilemmas: [
                    makeDilemma('cov_dilemma_1', 'The Bleeding Censer', 'An untouched silver censer hangs above two weeping prisoners chained to the nave pillar.', [
                        { label: 'Claim the Sanctified Ember (+2 Spell/Attack, +1 Pact Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'You seize the white coal; strength surges while Malakor notices your flame.' },
                        { label: 'Quench the Chain & Free Their Memory (+18 HP, Reveal Lore Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Warm light mends your wounds and etches a hidden tablet stanza into memory.' },
                        { label: 'Twist the Choir-Rune to Your Nature (Avatar Resonance)', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You bend the sanctuary’s own covenant into your bloodline and claim a boon.' }
                    ]),
                    makeDilemma('cov_dilemma_2', 'The Cracked Reliquary Mirror', 'Reflections inside the obsidian glass show how your rival fared one floor above.', [
                        { label: 'Shatter the Glass for Enchanted Silver (Enchant Weapon +2, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'Star-silver edges fuse onto your weapon at the cost of sliced palms.' },
                        { label: 'Leave an Anchor Candle for Lost Delvers (+20 Max MP/HP Boost)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'A quiet resolve settles across your armor like tempered mail.' },
                        { label: 'Command the Shadow in Your Name (Boon Draft)', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'The reflection bows to your true nature and yields an Aspect Boon.' }
                    ]),
                    makeDilemma('cov_dilemma_3', 'Threshold of the Seventh Chain', 'A massive iron bell blocks the inner sanctum, trembling with trapped vows.', [
                        { label: 'Strike the Bell with Full Force (+40 Gold, Alert Monsters)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Gold coins rain from the belfry while echoes rouse every sentinel nearby.' },
                        { label: 'Whisper Absolution Over the Chains (+Full Heal, Cure Poison)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Cool sanctuary wind washes through the vault, restoring body and mind.' },
                        { label: 'Consume the Oath-Spark Directly (Avatar Overload)', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Your innate form devours the bell’s charge for permanent mastery.' }
                    ])
                ],
                epilogueSeeds: {
                    victory: 'Sanctuary’s cracked bell rang true across the valleys as light returned to the obsidian spire.',
                    fallen: 'Only cold soot remained beside the broken chain, awaiting another hand to lift the lantern.',
                    alliedRival: 'Seren Ashveil stood vigil at the summit stones until the embers cooled.',
                    hostileRival: 'Rival blades stayed crossed in legend even beneath the ash.',
                    trueNameUsed: 'The forgotten name Tharion echoed once, shattering an age of tyranny.',
                    highHeat: 'Dark pacts carved upon your ribs left the mountain’s victory uneasy and feared.'
                }
            }
        },
        {
            id: 'clockwork_brass_reliquary',
            title: 'The Clockwork Reliquary of Brass',
            tagline: 'Steampunk piston-vaults built by a paranoid grand artificer.',
            badge: 'Clockwork Abyss • Steampunk Noir',
            blueprintOverrides: {
                archetypeId: 'clockwork_tomb',
                biome: 'gilded_treasury',
                mapLayout: 'clockwork',
                storyArc: 'clockwork_abyss',
                bestiary: 'clockwork_legion',
                heroOrigin: 'iron_golem',
                powerDiscipline: 'martial',
                victoryMode: 'boss_kill',
                goalDepth: 10,
                mutatorId: 'midas_vaults',
                hasTown: true,
                mithrilSmithing: true
            },
            storyBible: {
                moduleId: 'clockwork_brass_reliquary',
                title: 'The Clockwork Reliquary of Brass',
                subtitle: 'Ticking Pendulums of the Brass Citadel',
                premise: 'Grand Artificer Vexis locked time itself inside a descending ring-vault of spinning brass cogs and oil-fed automatons.',
                prologue: 'Every gear-tooth below Sanctuary measures one heartbeat stolen from the surface guilds. Break Vexis’s escapement core before the pendulum locks at zero.',
                lorekeeper: { name: 'Arch-Chronometer Lyra', title: 'Guild Inspector of Broken Pendulums', tradition: 'khazad', tone: 'Crisp steampunk noir investigator counting mainspring tension, brass dust, and precision steel', edgeVoiceHint: 'en-GB-SoniaNeural' },
                relic: { name: 'Chrono-Mainspring of the Ninth Hour', lore: 'A golden escapement wheel forged so no tyrant could halt history.' },
                townCast: {
                    elder: {
                        name: 'Inspector Lyra',
                        roleTitle: 'Clock-Guild Archivist',
                        linesByAct: [
                            'Vexis sealed the brass rings after his clockwork choir rebelled. Find three calibration plates to jam his override.',
                            'Piston-vents in Sector II feed oil straight toward the forge pistons. Step cautiously.',
                            'His copper owls carry Vexis’s voice across the gears. Three blueprints will expose his master-key.',
                            'The Meridian Pendulum swings just beyond Act IV. Your rival is already picking the tumblers.',
                            'Strike the Escapement Core. Speak the override serial if you cracked it from his plates.'
                        ],
                        avatarReactions: { golem: 'Forged chassis against forged tyrant — Vexis never expected his own iron to walk back downstairs!' }
                    },
                    quartermaster: { name: 'Garrick Copperpin', roleTitle: 'Tinker Broker', greeting: 'Springs, grease, and clean bandages — everything ticks for gold.', pactLine: 'Strange boiler heat rolling off your ribs, friend.' },
                    smith: { name: 'Master Torben', roleTitle: 'Brass-Forger', greeting: 'One precision honing pass per Act, sharper than any clock-hand.', temperLine: 'Pinion-balanced! That steel won’t chatter against bronze plate.' },
                    seer: { name: 'Aurelia Coil', roleTitle: 'Pendulum Reader', omenByAct: ['The brass dial trembles.', 'Oil lines run hot on Deck II.', 'A silver gear-key hides in the vaults.', 'Someone waits beside the fourth pinion.', 'Zero hour approaches.'], hintTemplate: 'My calipers point toward a blueprint plate' }
                },
                rival: {
                    name: 'Corvin Gearwright', title: 'Disgraced Apprentice', motive: 'To steal the Chrono-Mainspring before Vexis resets the vault.',
                    greeting: 'Nice chassis, tinker. Stay off my gear-rails or split the vault evenly.',
                    allyLine: 'A fair split beats getting flattened by brass turrets. Watch my blind gear.',
                    tradeLine: 'Clean coin for clean oil. No stripped threads.',
                    spareLine: 'You held the hammer high when my mainspring snapped. I owe you an escapement.',
                    betrayLine: 'All right, scrap-heap — let’s test whose rivets fail first!',
                    act4AllyShout: 'Bypassing the rear turret lock! Move in, partner!',
                    act4AmbushTaunt: 'Wrong turn at Pinion Four, scrap-metal! Empty your pack!',
                    cacheNote: 'Greased the floor hinge ahead and left spare oil + healing. — Corvin'
                },
                acts: [
                    makeAct('I', 'The Outer Winding House', 'Brass gears hum beneath oiled flagstones.', 'Slow tick-tock reverberates underfoot.', 'Sentinel Cog-Captain', 'Unregistered chassis detected!', 'Its flywheel spins down with a dying whine.'),
                    makeAct('II', 'Pinion Gallery', 'Lubricant slicks pool under rotating walkways.', 'Steam hisses between bronze valves.', 'Clockwork Owl-Marshal', 'Calibrating lethal trajectory.', 'Gilded feathers scatter beside crushed springs.'),
                    makeAct('III', 'The Oil-Spindle Core', 'Turrets sweep interlocking sightlines across rings.', 'Piston chambers slam on steady beats.', 'Grand Automaton Krell', 'Armor integrity check: hostile.', 'Krell collapses in a hail of brass rivets.'),
                    makeAct('IV', 'Meridian Escapement', 'Pendulum blades sweep above magma conduits.', 'Bell-chimes mark imminent overload.', 'Chrono-Warden Halx', 'The Ninth Hour rejects trespassers!', 'Halx’s regulator crystal cracks cleanly.'),
                    makeAct('V', 'Throne of Perpetual Gears', 'A colossal golden balance-wheel dominates the vault.', 'Arch-Artificer Vexis adjusts brass spectacles above you.', 'Arch-Artificer Vexis', 'Time belongs to the maker who counts every tick!', 'The great pendulum pauses at dawn’s true hour.')
                ],
                loreTablets: [
                    { id: 'clk_1', title: 'Schematic Sheet 01', text: 'Vexis built a master shutoff frequency keyed to his apprentice badge.', clue: 'Serial Part I: OMEGA-7.' },
                    { id: 'clk_2', title: 'Turbine Pressure Log', text: 'Excess boiler oil floods the gallery floors whenever invaders force the outer vaults.', clue: 'Flame ignites gallery oil.' },
                    { id: 'clk_3', title: 'Artificer’s Cipher Plate', text: 'Etched inside the main balance rim: "Vexis-Zero-Clockwork" disables magnetic shields.', clue: 'Serial Part II: VEXIS-ZERO.' },
                    { id: 'clk_4', title: 'Copper Owl Telemetry', text: 'Three calibration stamps confirm the full verbal override cipher.', clue: 'Override key unlocked.' },
                    { id: 'clk_5', title: 'Guild Pay Ledger', text: 'Most delvers fell not to blades, but to crossed steam and caustic pipes.', clue: 'Watch vents in narrow vaults.' },
                    { id: 'clk_6', title: 'Notes on Living Iron', text: 'Iron can learn conscience faster than men can unlearn greed.', clue: 'Temper with mercy.' }
                ],
                nemesis: {
                    name: 'Arch-Artificer Vexis', title: 'Lord of the Ninth Hour', origin: 'Exiled Grand Master of the Brass Guild',
                    trueName: 'Override Zero-Vexis-Seven', weaknessKey: 'shatter_ward', weaknessDesc: 'Speaking the master calibration serial shorts out his magnetic clockwork shield.',
                    whispers: ['Pinion Two held nothing of value — my real pistons spin deeper.', 'You broke Krell? I cast three stronger before breakfast.', 'At Meridian, even time bends toward my workbench.'],
                    phase2Taunt: 'Engaging Auxiliary Escapement — try dodging every cog at once!',
                    phase3Taunt: 'If I stop ticking, the whole Brass Vault crushes us both!',
                    trueNameStaggerLine: 'Vexis’s brass regulator sparks violently: "Wait — how did you extract the master serial?!"'
                },
                shrineDilemmas: [
                    makeDilemma('clk_dil_1', 'Pressurized Regulator Console', 'A master steam valve offers power routing or relief for trapped guild workers.', [
                        { label: 'Overclock Output Manifold (+2 Attack, +1 Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'Gears roar louder across your gauntlets while alarms chime below.' },
                        { label: 'Vent Steam to Free Trapped Workers (+18 HP, +Tablet Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Grateful mechanics hand up an etched bronze blueprint fragment.' },
                        { label: 'Fuse Brass Core to Origin Chassis (Avatar Boon)', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Your form absorbs the dynamo spark cleanly.' }
                    ]),
                    makeDilemma('clk_dil_2', 'The Unwinding Treasury Lock', 'Gold pistons guard an experimental mainspring.', [
                        { label: 'Force the Pinion for Tempered Alloys (+2 Weapon Enchant, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'Hot shavings bite your hands as your weapon hardens.' },
                        { label: 'Stabilize the Escapement Springs (+20 Resilience)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'Balanced springs steady every footstep.' },
                        { label: 'Rewrite the Pinion Glyph (Boon Draft)', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You bend the mechanism into a chimera boon.' }
                    ]),
                    makeDilemma('clk_dil_3', 'Meridian Chime Altar', 'A crystalline pendulum waits before Vexis’s door.', [
                        { label: 'Harvest Brass Capacitors (+40 Gold, Wake Vault)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Gold coins pour down the chute while chimes wake the floor.' },
                        { label: 'Reset the Balance to Harmony (Full Restore)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Clear acoustic resonance mends cracks and clears fatigue.' },
                        { label: 'Overload Pendulum With Innate Power', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You surge forward wrapped in tuned kinetic force.' }
                    ])
                ],
                epilogueSeeds: {
                    victory: 'Brass gears settled into quiet service once Vexis’s stolen hours returned to the guilds.',
                    fallen: 'Somewhere beneath Pinion Four, another watch still ticks beside silent boots.',
                    alliedRival: 'Corvin hung up his crowbar to reopen the public guild clocktower.',
                    hostileRival: 'Corvin’s stolen key was found rusted inside an empty bullion chest.',
                    trueNameUsed: 'Three stolen blueprints proved mightier than a hundred turrets.',
                    highHeat: 'The Citadel still hums restlessly whenever midnight tolls.'
                }
            }
        },
        {
            id: 'crown_unburied_king',
            title: 'Crown of the Unburied King',
            tagline: 'Gothic frost-catacomb horror ruled by a bone-stitching hierophant.',
            badge: 'Frosted Crypt • Gothic Dread',
            blueprintOverrides: {
                archetypeId: 'frosted_ossuary',
                biome: 'frozen_wastes',
                mapLayout: 'classic',
                storyArc: 'ossuary_crown',
                bestiary: 'undead_horde',
                heroOrigin: 'red_dragon',
                powerDiscipline: 'arcane',
                victoryMode: 'boss_kill',
                goalDepth: 10,
                mutatorId: 'stygian_fog',
                hasTown: true,
                unidentifiedAppearances: true
            },
            storyBible: {
                moduleId: 'crown_unburied_king',
                title: 'Crown of the Unburied King',
                subtitle: 'Requiem Beneath the Pale Rime',
                premise: 'Beneath glacial catacombs, Hierophant Vespera stitches an undying kingdom of frost-bound marrow around the Crown of the Unburied King.',
                prologue: 'Rime creeps up Sanctuary’s well-curb by twilight. Below the frostline, dead monarchs rise whenever Vespera turns another page of her pale missal.',
                lorekeeper: { name: 'Sister Morwen', title: 'Watcher of the Silver Vigil', tradition: 'beleriand', tone: 'Haunted gothic prose of pale rime, bone chimes, and cold cathedral lamps', edgeVoiceHint: 'en-GB-LibbyNeural' },
                relic: { name: 'Crown of the Unburied King', lore: 'Hammered pale platinum that binds winter sleep to royal graves.' },
                townCast: {
                    elder: {
                        name: 'Sister Morwen', roleTitle: 'Vigil Keeper',
                        linesByAct: [
                            'Frost seals Vespera’s crypt from ordinary flame. Three ossuary tablets name who she was before she stole the Crown.',
                            'Warm oil still burns cleanly on frost-crusted stone — use dragonfire or oil when cold locks your boots.',
                            'Her pale choir remembers no living sun, only Vespera’s silver needle.',
                            'Beyond the Glacier Arch stands her unburied vanguard.',
                            'Speak her mortal covenant name beside the pale throne and watch the rime splinter.'
                        ],
                        avatarReactions: { dragon: 'A wyrm whose breath defies eternal frost! Spend gold carefully — a dragon’s hoard bolsters even scale and bone.' }
                    },
                    quartermaster: { name: 'Fenn the Lamp-Bearer', roleTitle: 'Ration Warden', greeting: 'Oil-warmth keeps fingers limber below the frostline.', pactLine: 'Even winter shrinks from dark pacts etched that deep.' },
                    smith: { name: 'Wulfric Cold-Hammer', roleTitle: 'Frost-Iron Smith', greeting: 'Cold steel snaps unless tempered properly. Step to the hearth once per Act.', temperLine: 'Blue-tempered and tough against winter shatter!' },
                    seer: { name: 'Isolde Rime-Sight', roleTitle: 'Glacial Seer', omenByAct: ['Cold draughts climb.', 'Ice slicks wait under Act II arches.', 'Bone steles whisper one name.', 'An old rival shivers in the dark ahead.', 'Vespera’s needle pauses above the Crown.'], hintTemplate: 'Frost cracks near an untouched stele' }
                },
                rival: {
                    name: 'Lucian Gravewarden', title: 'Exiled Pale Hunter', motive: 'To bury his fallen sister’s bones before Vespera crowns her.',
                    greeting: 'Keep your flame bright, traveler. Frost blurs friend from corpse down here.',
                    allyLine: 'You fight winter itself? Then walk beside me to the Glacier Arch.',
                    tradeLine: 'Take the lamp-oil and leave warm steel clean.',
                    spareLine: 'You spared a tired grave-digger. I won’t forget that warmth.',
                    betrayLine: 'Then let the crypt decide which of us walks back to daylight!',
                    act4AllyShout: 'Lucian Gravewarden holds the pale flank! Burn her choir down!',
                    act4AmbushTaunt: 'Winter collects every debt eventually! Steel up!',
                    cacheNote: 'Cleared the ice drift at the gate and left provisions inside the alcove. — Lucian'
                },
                acts: [
                    makeAct('I', 'Rimestone Porch', 'Hoarfrost coats every lintel above the bone stairs.', 'Breath hangs white beside your torch.', 'Pale Sexton Malen', 'None disturb the winter ledger!', 'Malen topples across icy flagstones.'),
                    makeAct('II', 'Gallery of Frozen Saints', 'Translucent frost sheets sheath the crypt floor.', 'Icicles chime cleanly from ceiling arches.', 'Frost-Cantor Ysolde', 'Sing no living breath below!', 'Her frost-harp shatters into pale shards.'),
                    makeAct('III', 'Hall of Silver Needles', 'Bone standards line frozen corridors.', 'Cold winds whirl frost crystals around pillars.', 'Tomb-Marshal Karr', 'Your heat offends the Crown!', 'Karr’s ancient plate cracks cleanly.'),
                    makeAct('IV', 'The Glacier Ossuary', 'Blue ice towers beside bone vaults.', 'A pale bell rings once inside the core.', 'Winter Knight Doric', 'Turn back before marrow freezes!', 'Doric bows and crumbles into dust.'),
                    makeAct('V', 'Throne of the Unburied King', 'Frozen platinum gleams above silver dust.', 'Hierophant Vespera rises behind the Unburied Crown.', 'Hierophant Vespera', 'Death is merely careless sleep — my needle finishes what kings began!', 'Sun-warmth pierces the glacial dome as the Crown stills.')
                ],
                loreTablets: [
                    { id: 'crn_1', title: 'Rime-Etched Missal I', text: 'Before taking the Hierophant veil, Vespera mourned at an empty winter bier.', clue: 'Her grief outgrew mercy.' },
                    { id: 'crn_2', title: 'Treatise on Skid-Ice', text: 'Fire turns glacial rime into steam clouds that blind bone archers.', clue: 'Fire melts frost sheets cleanly.' },
                    { id: 'crn_3', title: 'Carved Coffin Plate', text: 'Beneath three layers of ice reads her erased baptism: "Miriel of Pale Hearth".', clue: 'Name I: MIRIEL.' },
                    { id: 'crn_4', title: 'Sexton’s Marginalia', text: 'Speak "Miriel" where she stitched the Crown and her frost-ward loses anchor.', clue: 'Vespera fears her living name.' },
                    { id: 'crn_5', title: 'Kingsguard Epitaph', text: 'True royalty rests when light enters the bone-hall.', clue: 'Bring warmth to Act V.' },
                    { id: 'crn_6', title: 'Vigil Hymn', text: 'Warmth is shared light, never hoarded ash.', clue: 'Mercy outlasts rime.' }
                ],
                nemesis: {
                    name: 'Hierophant Vespera', title: 'Weaver of Pale Rime', origin: 'Broken Mourner of the Silver Vigil',
                    trueName: 'Miriel of Pale Hearth', weaknessKey: 'shatter_ward', weaknessDesc: 'Speaking her true name Miriel cracks her glacial phylactery ward.',
                    whispers: ['You melt only surface frost; deeper stone remembers winter for centuries.', 'Every corpse you slay merely returns to my needle quicker.', 'Wait at the Glacier Gate, warm-blooded spark — let us measure your pulse.'],
                    phase2Taunt: 'Winter’s second veil closes — let cold sleep take your breath!',
                    phase3Taunt: 'Touch not the Crown! Better we freeze together forever!',
                    trueNameStaggerLine: 'Vespera’s frost needle slips from pale fingers: "Miriel...? No — that hearth burned cold ages ago!"'
                },
                shrineDilemmas: [
                    makeDilemma('crn_d1', 'The Frozen Bier of Saints', 'Frozen offerings rest beside an extinguished silver lamp.', [
                        { label: 'Pry Loose the Pale Rings (+2 Power, +1 Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'Cold platinum bites deep while shadows turn attentive.' },
                        { label: 'Light the Lamp Over Silent Bones (+18 HP, +Tablet Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Warmth returns to your hands and reveals frost-etched script.' },
                        { label: 'Breathe Your Innate Power Upon the Rime', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'The frozen shrine yields a tailored Chimera Boon.' }
                    ]),
                    makeDilemma('crn_d2', 'Needle-Reliquary of Silver', 'Thread of starlight hangs poised above frost-bitten armor.', [
                        { label: 'Thread Frozen Edge Into Weapon (+2 Enchant, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'Rime-steel cuts sharp while frost numbs your fingers.' },
                        { label: 'Mend the Broken Saint-Shroud (+20 Max Vitality)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'Quiet Vigil grace settles over your armor.' },
                        { label: 'Claim the Shrine’s Ancient Spark', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'An Aspect Boon crystallizes out of thin winter mist.' }
                    ]),
                    makeDilemma('crn_d3', 'Bell-Cairn of the Unburied', 'An ancient platinum bell guards the frost-throne descent.', [
                        { label: 'Loot the Cairn Offerings (+40 Gold, Rouse Crypt)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Coins clatter across ice as skeletal sentinels stir.' },
                        { label: 'Toll the Peace Requiem (Full Heal & Purge)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Clear bell-notes banish chill and mend wounds.' },
                        { label: 'Absorb the Requiem Resonance', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Your inner fire drinks the winter bell’s strength.' }
                    ])
                ],
                epilogueSeeds: {
                    victory: 'Warm water ran cleanly down the glacier stair as Vespera’s long winter ended.',
                    fallen: 'Fresh rime sealed the ossuary porch once more over an unlit lantern.',
                    alliedRival: 'Lucian carried his sister’s silver locket back up into winter sunlight.',
                    hostileRival: 'Frozen footprints beside the threshold told only half their duel.',
                    trueNameUsed: 'Hearing "Miriel" softly spoken cracked an empire built on grief.',
                    highHeat: 'Dark oaths kept the mountain snows stained amber until spring.'
                }
            }
        },
        {
            id: 'fungal_choir_beneath',
            title: 'The Fungal Choir Beneath',
            tagline: 'Bioluminescent caverns humming with living mycelium and spore-song.',
            badge: 'Bioluminescent Cavern • Eco-Weird',
            blueprintOverrides: {
                archetypeId: 'emerald_spore',
                biome: 'bioluminescent',
                mapLayout: 'caverns',
                storyArc: 'spore_choir',
                bestiary: 'fungal_hive',
                heroOrigin: 'ranger',
                powerDiscipline: 'songs',
                victoryMode: 'three_runes',
                goalDepth: 10,
                mutatorId: 'living_physics',
                hasTown: true,
                evolvingAllies: true
            },
            storyBible: {
                moduleId: 'fungal_choir_beneath',
                title: 'The Fungal Choir Beneath',
                subtitle: 'Harmonies of the Glowing Mycelium',
                premise: 'Deep beneath moss-lit grottoes, a chorus of glowing caps sings forgotten memories into living spore-clouds—unless you claim the three Song-Runes.',
                prologue: 'Teal dust drifts across the stone well each evening, humming notes nobody in Sanctuary ever taught. Down in the grottoes, something vast is listening back.',
                lorekeeper: { name: 'Chorus-Keeper Sylva', title: 'Hermit of the Bioluminescent Shelf', tradition: 'bioluminescent', tone: 'Dreamy botanical eco-fantasy rich in damp stone, glowing gills, spore clouds, and fragile beauty', edgeVoiceHint: 'en-AU-NatashaNeural' },
                relic: { name: 'Three Harmonic Mycelia-Runes', lore: 'Living amber crystals grown along subterranean tree-roots to anchor cavern silence.' },
                townCast: {
                    elder: { name: 'Hermit Sylva', roleTitle: 'Mycelial Botanist', linesByAct: ['The Choir sings sweet while stealing breath. Find three stone root-markers to quiet its Sovereign.', 'Glowing caps in the upper grotto leak violet confusion spores.', 'Listen to the root-chord; your songs turn wild caverns toward truce.', 'Two runes glow already if you walked steady.', 'Beneath the Heart-Cap waits the Mycelial Sovereign itself.'], avatarReactions: {} },
                    quartermaster: { name: 'Bran Moss-Pocket', roleTitle: 'Spore-Trader', greeting: 'Dried herbs, clean water, and wax earplugs for deep choir shafts.', pactLine: 'Even the moss recoils slightly from your pact-brand.' },
                    smith: { name: 'Tamsin Bog-Iron', roleTitle: 'Root-Anvil Forger', greeting: 'Acid spores dull cheap blades fast. Step up for a coat of oil-temper.', temperLine: 'Sealed against mist and rot — sharp through any bloom.' },
                    seer: { name: 'Vesper Cap-Seer', roleTitle: 'Grotto Reader', omenByAct: ['Teal spores drift.', 'Root bridges span deep pools ahead.', 'Three stone markers carry old root-names.', 'A cautious tracker shadows your torchlight.', 'The Great Bell-Cap pulses below.'], hintTemplate: 'Bioluminescent moss blooms beside a stele' }
                },
                rival: {
                    name: 'Nolan Bogstride', title: 'Rune-Poacher', motive: 'To sell the glowing Song-Runes intact to surface alchemists.',
                    greeting: 'Watch the wet stones, ranger. The floor sings when it’s hungry.',
                    allyLine: 'A song-weaver beats swinging wildly at mist. Let’s walk the root-spans together.',
                    tradeLine: 'Fair barter below the water-line.',
                    spareLine: 'Could’ve fed me to the molds and didn’t. Much obliged.',
                    betrayLine: 'All right, choir-lover — let’s see whose boots sink first!',
                    act4AllyShout: 'Holding the root-span with you, friend! Take down the bloom!',
                    act4AmbushTaunt: 'Wrong bridge, traveler — drop the runes!',
                    cacheNote: 'Tied dry rations to the root-pillar near the stair. — Nolan'
                },
                acts: [
                    makeAct('I', 'Luminous Shelf', 'Emerald moss blankets wet cavern ledges.', 'Soft chimes float across underground pools.', 'Spore-Guard Shroom', 'Only Choir-kin pass!', 'The giant cap collapses in silent teal dust.'),
                    makeAct('II', 'Spore-Mist Floodway', 'Bridges wind across bioluminescent pools.', 'Violet clouds drift lazily from side vents.', 'Cantor Puffball', 'Breathe deep and forget!', 'Clean cave draft sweeps away the violet cloud.'),
                    makeAct('III', 'The Singing Galleries', 'Giant gill-arches chime whenever footsteps fall.', 'Deep subterranean bass hums through bone.', 'Mycelial Warden', 'Your footsteps mar the chord!', 'Wooden chitin cracks like dry bark.'),
                    makeAct('IV', 'Root-Crown Cistern', 'Submerged roots glow pale cyan beneath oil slicks.', 'Three harmonic echoes meet below.', 'Choir Sentinel Gloom', 'Join the root-mind!', 'Silent spores settle gently over dark water.'),
                    makeAct('V', 'Heart of the Mycelial Sovereign', 'Colossal glowing pillars canopy a living throne.', 'The Sovereign sings with a thousand stolen voices.', 'Mycelial Sovereign', 'Lay down stone and song — become endless bloom!', 'Sweet clear cave air rushes into the silent vault.')
                ],
                loreTablets: [
                    { id: 'fng_1', title: 'Root-Bark Carving I', text: 'Fire burns away spore-clouds instantly, though damp pools check wildfire spread.', clue: 'Fire clears violet mist.' },
                    { id: 'fng_2', title: 'Botanist’s Wax Tablet', text: 'Before blooming wild, the Sovereign grew from a single seed named "Orelia-Silence".', clue: 'Seed syllable: ORELIA.' },
                    { id: 'fng_3', title: 'Moss-Pressed Hymn', text: 'Sound and stillness balance only when all three root-words ring out: "Orelia-Quiet-Chord".', clue: 'Root-word unlocked.' },
                    { id: 'fng_4', title: 'Bridge-Builder Tally', text: 'Do not shove spore-beasts into chasms if you seek their alchemy dust.', clue: 'Water conducts lightning.' },
                    { id: 'fng_5', title: 'Elder Fungus Etching', text: 'Those who sing songs of protection repel confusion spores effortlessly.', clue: 'Songs calm chaos.' },
                    { id: 'fng_6', title: 'Final Root Note', text: 'Every cavern heals once the over-bloom sleeps.', clue: 'Balance remains.' }
                ],
                nemesis: {
                    name: 'The Mycelial Sovereign', title: 'First Voice of the Grotto', origin: 'Ancient subterranean root-consciousness',
                    trueName: 'Orelia Quiet Chord', weaknessKey: 'shatter_ward', weaknessDesc: 'Speaking its quiescent root-name disrupts its harmonic spore-carapace.',
                    whispers: ['Why silence a chorus that remembers every song ever wept?', 'Every drop of water carries our spores nearer your boots.', 'Come stand beneath the Great Cap — let us hear your heartbeat harmonize.'],
                    phase2Taunt: 'Bloom Second Chorus — scatter golden spores across every stone!',
                    phase3Taunt: 'If the Choir breaks, no seed will ever glow beneath these hills again!',
                    trueNameStaggerLine: 'The Great Cap shudders into silent emerald dimness as its ancient quiet-name resonates!'
                },
                shrineDilemmas: [
                    makeDilemma('fng_d1', 'The Luminous Dew-Basin', 'Sweet glowing nectar pools inside a natural stone bowl.', [
                        { label: 'Distill Toxic Edge (+2 Attack, +1 Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'Venomous sheen clings to your gear as deep tendrils stir.' },
                        { label: 'Share Clean Water Along Root-Sprigs (+18 HP, +Tablet Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Healthy moss parts to reveal ancient carved bark.' },
                        { label: 'Shape the Living Dew to Your Nature', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Grotto magic settles cleanly into a Chimera Boon.' }
                    ]),
                    makeDilemma('fng_d2', 'Amber Root-Pillar', 'Golden sap crystal pulses inside living bark.', [
                        { label: 'Carve Raw Resin Into Weapon (+2 Enchant, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'Stinging sap hardens your blade into living ironwood.' },
                        { label: 'Seal Torn Roots Gently (+20 Vitality)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'Cool cave mist knits endurance into your bones.' },
                        { label: 'Absorb the Amber Resonance', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'An Aspect Boon blooms warmly across your ribs.' }
                    ]),
                    makeDilemma('fng_d3', 'The Silent Mushroom Ring', 'A glowing circle offers pause before the Sovereign grotto.', [
                        { label: 'Pluck Golden Truffles (+40 Gold, Rouse Grotto)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Prized spores rattle into your satchel while alarms echo.' },
                        { label: 'Rest Inside Quiet Stillness (Full Restore)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Pure subterranean springwater clears every toxin.' },
                        { label: 'Channel the Ring’s Primal Pulse', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You seize a radiant Chimera Boon.' }
                    ])
                ],
                epilogueSeeds: {
                    victory: 'The oppressive spore-hum softened into gentle bioluminescent calm across every grotto.',
                    fallen: 'Soft emerald moss soon covered one more quiet explorer beside the dark water.',
                    alliedRival: 'Nolan left the runes rooted below and mapped safe paths for future botanists.',
                    hostileRival: 'Only muddy footprints beside a torn satchel marked Nolan’s haste.',
                    trueNameUsed: 'The old quiet-chord stilled a century of fevered bloom.',
                    highHeat: 'Wildfire scars lingered black upon living roots for years.'
                }
            }
        },
        {
            id: 'shattered_star_void',
            title: 'Shattered Star of the Astral Void',
            tagline: 'Magma islands and reality-bending eldritch gaze inside a chaotic rift.',
            badge: 'Chaos Rift • Cosmic Eldritch',
            blueprintOverrides: {
                archetypeId: 'chaos_maiden',
                biome: 'chaos_rift',
                mapLayout: 'magma_islands',
                storyArc: 'crown_of_cinders',
                bestiary: 'eldritch_void',
                heroOrigin: 'beholder',
                powerDiscipline: 'arcane',
                victoryMode: 'boss_kill',
                goalDepth: 10,
                mutatorId: 'chaos_surge',
                hasTown: true,
                chimeraChaos: true
            },
            storyBible: {
                moduleId: 'shattered_star_void',
                title: 'Shattered Star of the Astral Void',
                subtitle: 'Fragments Adrift Above the Rift-Caldera',
                premise: 'When a fallen star fractured the abyssal crust, islands of basalt floated over lava under the gaze of the Unbound Archon.',
                prologue: 'Violet auroras twist above Sanctuary whenever the caldera vents open. Six rings, one central antimagic lens, and the burning Void between them.',
                lorekeeper: { name: 'Orbius the Star-Measured', title: 'Chronicler of the Fractured Firmament', tradition: 'zot', tone: 'Razor-sharp eldritch cosmic awe amidst unstable lava islands and dimensional rifts', edgeVoiceHint: 'en-GB-RyanNeural' },
                relic: { name: 'Star-Core of Unbroken Geometry', lore: 'Seven-faceted astral quartz holding rift gravity steady.' },
                townCast: {
                    elder: { name: 'Arch-Watcher Orbius', roleTitle: 'Rift Astronomer', linesByAct: ['Three obsidian star-charts record the Unbound Archon’s true celestial designation.', 'Magma bridges punish careless steps — levitation or gaze beats haste.', 'Chaos surges bend spells toward wild forms down here.', 'Beware Act IV; someone stalks the caldera bridges.', 'Invoke the Archon’s star-cipher to collapse its astral ward!'], avatarReactions: { beholder: 'Six rings and an unblinking gaze — perhaps only an aberration can look back into the Void without blinking!' } },
                    quartermaster: { name: 'Kael Void-Sutler', roleTitle: 'Star-Broker', greeting: 'Rings, wards, and fire-proofed phials — reality gets expensive past D:4.', pactLine: 'Even chaos takes notice of pacts etched like those.' },
                    smith: { name: 'Vorn Star-Anvil', roleTitle: 'Meteor Smith', greeting: 'Star-iron takes an edge unlike earthly metal — step up once per Act.', temperLine: 'Meteor-hardened! That glint won’t warp near lava.' },
                    seer: { name: 'Astraea Void-Glass', roleTitle: 'Prism Seer', omenByAct: ['Stars drift inward.', 'Caldera bridges narrow on Floor 2.', 'Three cipher prisms sleep along the islands.', 'An opportunist watches the fourth caldera.', 'The Unbound Archon unfolds across eternity.'], hintTemplate: 'My lens catches a waiting star-tablet' }
                },
                rival: {
                    name: 'Zarek Riftwalker', title: 'Plane-Skimmer', motive: 'To harvest star-quartz fragments before the caldera collapses.',
                    greeting: 'Nice levitation, tyrant. Don’t blast my bridge while I cross.',
                    allyLine: 'A central disintegration eye beats crossing lava alone. Let’s cover each other.',
                    tradeLine: 'Clean star-shard barter — no cursed junk.',
                    spareLine: 'Didn’t push me over the brim when you had every chance. Respect.',
                    betrayLine: 'All right, floating eyeball — let’s see which lens fractures first!',
                    act4AllyShout: 'Rift-bridge locked! Blast the Archon’s guard!',
                    act4AmbushTaunt: 'Wrong island, star-gazer! Pay toll or fall!',
                    cacheNote: 'Anchored a supply crate on the north basalt lip. — Zarek'
                },
                acts: [
                    makeAct('I', 'The Outer Caldera Rim', 'Violet dust drifts across molten fissures.', 'Rift embers sparkle overhead.', 'Rift-Gazer Krix', 'Unauthorized orbit!', 'Krix winks out into silent stardust.'),
                    makeAct('II', 'Shattered Basalt Archipelago', 'Lava rivers divide hovering stone islands.', 'Molten convection warms the stone.', 'Chaos Weaver Sarn', 'Watch reality fold inward!', 'Sarn’s robes scatter like burnt parchment.'),
                    makeAct('III', 'Hall of Inverted Mirrors', 'Astral crystals bend light into shifting prisms.', 'Starlight hums inside stone columns.', 'Star-Warden Ixol', 'Geometry rejects mortal eyes!', 'Ixol cracks cleanly along six facets.'),
                    makeAct('IV', 'Bridge of the Rift-Crown', 'White-hot magma laps at narrow obsidian spans.', 'Reality shivers at every step.', 'Astral Harbinger Vael', 'None cross the final horizon!', 'Vael’s crown dims into cold iron.'),
                    makeAct('V', 'Core of the Shattered Star', 'Zero-gravity shards circle a radiant void.', 'The Unbound Archon blazes above the caldera!', 'The Unbound Archon', 'Become another drifting shard inside my endless constellation!', 'Gravity settles gently as the Star-Core calms the rift.')
                ],
                loreTablets: [
                    { id: 'ast_1', title: 'Rift-Prism Plate I', text: 'An Archon is bound by three coordinates: angle, burn, and origin-star.', clue: 'Coordinate I: CYGNUS-IX.' },
                    { id: 'ast_2', title: 'Caldera Heat Table', text: 'Shoving foes off island edges into molten lava ends protracted duels instantly.', clue: 'Shoves turn magma lethal.' },
                    { id: 'ast_3', title: 'Disintegration Lens Note', text: 'Beholder rays carve straight bridges through solid obsidian walls.', clue: 'Carve custom shortcuts.' },
                    { id: 'ast_4', title: 'Star-Core Index IV', text: 'Speak "Cygnus-Null-Vector" before the Core to break astral invulnerability.', clue: 'True Name complete.' },
                    { id: 'ast_5', title: 'Vigil of the Six Rings', text: 'Six rings focus elemental mastery far past mortal hands.', clue: 'Equip every ring slot.' },
                    { id: 'ast_6', title: 'Firmament Elegy', text: 'Even fallen stars seek stillness rather than endless burning.', clue: 'Peace follows triumph.' }
                ],
                nemesis: {
                    name: 'The Unbound Archon', title: 'Weaver of Shattered Light', origin: 'Living Singularity of the Fallen Star',
                    trueName: 'Cygnus Null Vector', weaknessKey: 'shatter_ward', weaknessDesc: 'Speaking its exact coordinate string collapses its phase refraction field.',
                    whispers: ['Every island crumbles toward my gravity well soon enough.', 'Chaos favors bold hands — yet my geometry outlasts flesh.', 'Bring your six rings to the Caldera Heart and measure yourself against starfire!'],
                    phase2Taunt: 'Split Orbit — endure twin astral flares!',
                    phase3Taunt: 'If my core fractures, the sky itself caves inward!',
                    trueNameStaggerLine: 'The Archon’s blazing facets flicker off axis as the Void hears its true coordinate!'
                },
                shrineDilemmas: [
                    makeDilemma('ast_d1', 'Suspended Star-Shard', 'A trembling violet crystal hovers over molten basalt.', [
                        { label: 'Drain Raw Warp Energy (+2 Magic/Strike, +1 Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'Crackling violet power floods your veins as the rift notices.' },
                        { label: 'Anchor the Shard Carefully (+18 HP, +Tablet Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Calmed starlight heals fractures and projects hidden runes.' },
                        { label: 'Attune Shard Through Innate Gaze', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You bend the shard cleanly into an Aspect Boon.' }
                    ]),
                    makeDilemma('ast_d2', 'Astral Refraction Fountain', 'Liquid starlight swirls cleanly between lava chutes.', [
                        { label: 'Quench Steel in Starlight (+2 Enchant, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'White-hot edges bite palms before settling mirror-sharp.' },
                        { label: 'Cool the Magma Rim (+20 Ward)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'A shimmering shield settles around your form.' },
                        { label: 'Sip the Astral Stream Directly', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Chimera energies crystalize around your core.' }
                    ]),
                    makeDilemma('ast_d3', 'The Rift Beacon', 'An ancient beacon hums before Act V’s caldera.', [
                        { label: 'Strip Gold Filaments (+40 Gold, Alert Islands)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Heavy bullion drops free while echoes wake guardians.' },
                        { label: 'Tune Beacon for Safe Passage (Full Heal & Purge)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Clear harmonics mend every wound.' },
                        { label: 'Overload Beacon Into Aspect', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Radiant resonance grants a new Boon.' }
                    ])
                ],
                epilogueSeeds: {
                    victory: 'The fractured star stabilized into calm violet twilight above quiet magma channels.',
                    fallen: 'Lava swallowed one bright spark back into the drifting basalt ring.',
                    alliedRival: 'Zarek set up a safe star-lantern beacon at the upper rim.',
                    hostileRival: 'Broken prism glass marked Zarek’s final island stand.',
                    trueNameUsed: 'The true coordinate fractured astral arrogance in a single spoken breath.',
                    highHeat: 'Rift-auroras still flicker crimson above the horizon.'
                }
            }
        },
        {
            id: 'crimson_masque_oath',
            title: 'Blood Oath of the Crimson Masque',
            tagline: 'Moonlit gothic keep steeped in vampiric politics and noble betrayal.',
            badge: 'Shadow Keep • Vampire Gothic',
            blueprintOverrides: {
                archetypeId: 'crimson_masque',
                biome: 'shadow_keep',
                mapLayout: 'cathedral',
                storyArc: 'sovereign_heist',
                bestiary: 'undead_horde',
                heroOrigin: 'vampire_scion',
                powerDiscipline: 'blood_shadow',
                victoryMode: 'boss_kill',
                goalDepth: 10,
                mutatorId: 'blood_moon',
                hasTown: true,
                wantedBounties: true
            },
            storyBible: {
                moduleId: 'crimson_masque_oath',
                title: 'Blood Oath of the Crimson Masque',
                subtitle: 'Velvet Halls of Countess Carmilla',
                premise: 'Behind velvet curtains in Shadow Keep, Countess Carmilla hosts an eternal midnight banquet fueled by stolen titles and blood-debts.',
                prologue: 'A wax-sealed invitation arrived on crimson parchment bearing your own bloodline crest. Claim your birthright—or break the Masque forever.',
                lorekeeper: { name: 'Chronicler Sebastian', title: 'Disgraced Courtier of Dusk', tradition: 'amber', tone: 'Razor-edged Amber courtly wit, velvet menace, dueling rapiers, and gothic intrigue', edgeVoiceHint: 'en-GB-RyanNeural' },
                relic: { name: 'Signet of the True Bloodline', lore: 'Heavy ruby signet bearing the original pre-usurpation house seal.' },
                townCast: {
                    elder: { name: 'Courtier Sebastian', roleTitle: 'Exiled Seneschal', linesByAct: ['Three torn invitation seals inside the keep expose Carmilla’s stolen lineage.', 'Dusk curtains hide rival duelists — watch every corner pillar.', 'In the Banquet Nave, wine and oil burn equally fierce.', 'Before the Dais Hall, your court rival waits to settle rank.', 'Utter Carmilla’s un-noble birth name beneath the chandeliers!'], avatarReactions: { vampire_scion: 'Return with rapier and twilight wings, scion — the Masque owes your house seven centuries of interest!' } },
                    quartermaster: { name: 'Vintner Claude', roleTitle: 'Cellar Broker', greeting: 'Rare vintages, clean silver, and healing draughts for restless guests.', pactLine: 'Sharp taste in infernal company tonight, my lord.' },
                    smith: { name: 'Dorian Blade-Wright', roleTitle: 'Duelist Armorer', greeting: 'A gentleman’s rapier deserves a proper balance once per Act.', temperLine: 'Keen as razor-glass at midnight!' },
                    seer: { name: 'Lady Claire', roleTitle: 'Tarot Reader', omenByAct: ['Masks whisper.', 'Velvet sconces flicker warm over cold blood.', 'Three parchment registries expose the lie.', 'Expect an old dueling partner before Act IV.', 'The High Table clears for one last dance.'], hintTemplate: 'My crimson tarot shows an unread registry' }
                },
                rival: {
                    name: 'Julian Velvet-Cloak', title: 'Bastard Duelist', motive: 'To seize Carmilla’s estate ring before the blood-moon sets.',
                    greeting: 'Fancy crossing blades beneath Carmilla’s rafters, scion?',
                    allyLine: 'Two blades clear the Banquet Hall far cleaner than one. Shall we dance together?',
                    tradeLine: 'Clean silver, noble terms.',
                    spareLine: 'A rare courtesy in this wicked house. Debt acknowledged.',
                    betrayLine: 'En garde beneath the sconces — let’s see whose footwork holds!',
                    act4AllyShout: 'Flanking from the gallery stair! Finish the Masque!',
                    act4AmbushTaunt: 'Invitation revoked, scion! Drop your steel!',
                    cacheNote: 'Left you a dark-vintage healing flask behind the velvet tapestry. — Julian'
                },
                acts: [
                    makeAct('I', 'The Velvet Foyer', 'Crimson rugs muffle footsteps past tall mirrors.', 'Faint harpsichord notes drift down from above.', 'Major-Domo Renard', 'Check your cloak — and your pulse!', 'Renard’s silver tray clatters down the stairs.'),
                    makeAct('II', 'Sunken Wine-Galleries', 'Puddles of spilled vintage darken cellar stone.', 'Candlelight flickers across vaulted alcoves.', 'Cellar Master Vane', 'No uninvited guests in the reserves!', 'Cork and steel tumble across dark stone.'),
                    makeAct('III', 'The Mirror Salon', 'Gilded pillars multiply every torch flame.', 'Laughter echoes down empty galleries.', 'Lady Isolde', 'How charming — fresh company for the Third Dance!', 'Silence settles over shattered glass.'),
                    makeAct('IV', 'The Chandelier Nave', 'Tall wax tapers blaze along upper balconies.', 'Carmilla’s herald sounds the fourth hour.', 'Count Orlov', 'Kneel before the Crimson Table!', 'Orlov’s rapier snaps at the hilt.'),
                    makeAct('V', 'The Midnight Throne Room', 'Crimson velvet surrounds an obsidian banquet dais.', 'Countess Carmilla raises a silver chalice in greeting.', 'Countess Carmilla', 'A pity — you could have worn the finest mask at midnight!', 'Dawn light floods tall stained windows as the Masque dissolves.')
                ],
                loreTablets: [
                    { id: 'msq_1', title: 'Stained Invitation Card', text: 'Carmilla forged her noble patent during the Plague Eclipse.', clue: 'No royal blood flows through her ring.' },
                    { id: 'msq_2', title: 'Seneschal’s Secret Diary', text: 'Her true maiden ledger reads: "Magdalena of Ash-Well".', clue: 'Name I: MAGDALENA.' },
                    { id: 'msq_3', title: 'Banquet Seating Chart', text: 'Uttering "Magdalena Ash-Well" before the court strips her immortal glamour.', clue: 'True Name unlocked.' },
                    { id: 'msq_4', title: 'Fencing Treatise', text: 'Bat-form glides cleanly past ground hazards and spilled vintage traps.', clue: 'Toggle Bat-Form [U] over hazards.' },
                    { id: 'msq_5', title: 'Ruby Ring Cipher', text: 'Keep three healing vials handy for midnight duelists.', clue: 'Drain keeps HP steady.' },
                    { id: 'msq_6', title: 'Dawn Window Charter', text: 'The keep opens only when truth outlasts vanity.', clue: 'Break the final mask.' }
                ],
                nemesis: {
                    name: 'Countess Carmilla', title: 'Hostess of the Crimson Masque', origin: 'Usurper of the Midnight Court',
                    trueName: 'Magdalena of Ash Well', weaknessKey: 'shatter_ward', weaknessDesc: 'Speaking her true peasant name strips her aristocratic blood-ward.',
                    whispers: ['How delightfully rude — ruining my foyer rugs so early.', 'My duelists dance far sharper below the chandeliers.', 'Save a waltz for the High Table, darling scion.'],
                    phase2Taunt: 'Enough manners — behold the true Crimson Masque!',
                    phase3Taunt: 'Dawn shall NEVER touch these velvet halls!',
                    trueNameStaggerLine: 'Carmilla drops her chalice in shock: "Wait — none at court know Magdalena!"'
                },
                shrineDilemmas: [
                    makeDilemma('msq_d1', 'Silver Blood-Fountain', 'Crimson vintage swirls inside a carved marble goblet pedestal.', [
                        { label: 'Drink Deep for Deadly Precision (+2 Attack, +1 Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'Sharp vigor surges while court hounds catch the scent.' },
                        { label: 'Pour Liberation Upon the Crest (+18 HP, +Tablet Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Silver engraving reveals a torn banquet page.' },
                        { label: 'Claim the Vintage Through Your Lineage', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'A Chimera Boon answers your noble blood.' }
                    ]),
                    makeDilemma('msq_d2', 'Duelist’s Velvet Mirror', 'A cracked court mirror reflects your true stance.', [
                        { label: 'Sharpen Blade on Gilded Glass (+2 Enchant, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'Your steel drinks a silver edge at subtle cost.' },
                        { label: 'Cover the Mirror in Vigil Silk (+20 Resilience)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'Calm poise shields you from illusion.' },
                        { label: 'Master Your Own Reflection', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You seize a matching Aspect Boon.' }
                    ]),
                    makeDilemma('msq_d3', 'The High Chandelier Pull-Chain', 'Golden chains suspend a hundred blazing tapers.', [
                        { label: 'Plunder Wax-Sealed Tithes (+40 Gold, Alert Court)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Gold spills across velvet as chimes alert guests.' },
                        { label: 'Kindle Clean Dawn-Light (Full Restore)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Warm clarity clears fatigue and poison alike.' },
                        { label: 'Bend Twilight Around Your Cloak', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'Shadowy brilliance crowns your aura.' }
                    ])
                ],
                epilogueSeeds: {
                    victory: 'Stained glass shattered into morning gold across quiet velvet carpets.',
                    fallen: 'One unclaimed mask still hangs beside an unfinished banquet card.',
                    alliedRival: 'Julian raised a silent glass toward dawn from the eastern balcony.',
                    hostileRival: 'Crossed silver hilts remained wedged inside the chandelier dais.',
                    trueNameUsed: 'Saying "Magdalena" reduced seven centuries of arrogance to trembling dust.',
                    highHeat: 'Whispers of blood-pacts haunted neighboring courts long after midnight.'
                }
            }
        }
    ]);

    function getFlagshipModule(id) {
        return FLAGSHIP_STORY_MODULES.find(m => m.id === id) || null;
    }

    function buildProceduralStoryBible(bp = {}) {
        const title = cleanStr(bp.title || (bp.wovenStory && bp.wovenStory.title) || 'The Forged Realm', 'The Forged Realm', 64);
        const subtitle = cleanStr(bp.subtitle || (bp.wovenStory && bp.wovenStory.subtitle) || 'Chronicle of the Deep Vaults', 'Chronicle of the Deep Vaults', 96);
        const biome = String(bp.biome || 'obsidian').toLowerCase();
        const nemName = cleanStr(bp.nemesisName || (bp.wovenStory && bp.wovenStory.nemesisName) || 'The Deep Overlord', 'The Deep Overlord', 64);
        const ws = (bp.wovenStory && typeof bp.wovenStory === 'object') ? bp.wovenStory : {};
        const elderRumor = cleanStr(bp.elderRumor || ws.elderRumor || `${nemName} guards the heart of ${title}.`, '', 220);
        const relicName = cleanStr(bp.goalItemName || 'Relic of the Core', 'Relic of the Core', 64);
        const guards = Array.isArray(ws.actGuardians) ? ws.actGuardians : [];
        const actsRaw = Array.isArray(bp.acts) && bp.acts.length === 5 ? bp.acts : [
            { act: 'I', title: 'Threshold of Stone', banner: `${title} awaits beyond the upper arch.` },
            { act: 'II', title: 'The First Seal', banner: 'Shadows lengthen through the lower halls.' },
            { act: 'III', title: 'Crucible of Depth', banner: 'Ancient ward-stones hum across the dark.' },
            { act: 'IV', title: 'Threshold of Reckoning', banner: 'Your foe marshals the inner guard.' },
            { act: 'V', title: 'Heart of the Realm', banner: `${nemName} awaits beside ${relicName}!` }
        ];
        const tradMap = { obsidian: 'westmarch', bioluminescent: 'bioluminescent', catacombs: 'beleriand', shadow_keep: 'amber', chaos_rift: 'zot', frozen_wastes: 'beleriand', gilded_treasury: 'khazad' };
        const trueName = `${nemName.split(/[\s,]+/)[0] || 'Ash'}-Vow-Unbound`;
        return {
            moduleId: cleanStr(bp.storyModuleId || '', '', 40) || null,
            title,
            subtitle,
            premise: cleanStr(elderRumor, `${nemName} holds ${relicName} beneath ${title}.`, 220),
            prologue: cleanStr(`At the edge of Sanctuary, the dark stairs plunge into ${title}, where ${nemName} keeps ${relicName}.`, '', 240),
            lorekeeper: {
                name: cleanStr(bp.chronicler || 'The Sovereign Archivist', 'The Sovereign Archivist', 48),
                title: cleanStr(`Chronicler of ${title}`, 'Chronicler of the Realm', 64),
                tradition: tradMap[biome] || bp.traditionKey || 'westmarch',
                tone: 'Grounded mythic fantasy following every scar, vow, and relic discovery',
                edgeVoiceHint: 'en-GB-RyanNeural'
            },
            relic: { name: relicName, lore: `${relicName}, anchor of ${title}.` },
            townCast: {
                elder: {
                    name: cleanStr(bp.chronicler || 'Elder Chronicler', 'Elder Chronicler', 40),
                    roleTitle: 'Keeper of Sanctuary Chronicles',
                    linesByAct: [elderRumor, 'Wards loosen across Act II; seek carved lore steles to learn your foe’s hidden name.', 'Half the delve lies behind you. Remember what the stones recorded.', 'Steel your pack before Act IV — your rival walks these same corridors.', `${nemName} awaits on the deepest stone. Bring truth as well as iron.`],
                    avatarReactions: {}
                },
                quartermaster: { name: 'Quartermaster Vance', roleTitle: 'Supply Broker', greeting: 'Potions, rations, and dry oil — fair coin for fair readiness.', pactLine: 'Strange embers burn behind your ribs. Spend wisely.' },
                smith: { name: 'Master Gloin', roleTitle: 'Sanctuary Anvil-Smith', greeting: 'Bring me honest steel once per Act for a true tempering edge.', temperLine: 'Clean anvil sparks! Your weapon holds a sharper edge now.' },
                seer: { name: 'Seer Lyssa', roleTitle: 'Lamp-Oracle', omenByAct: ['Omens gather below.', 'Beware hazards around the second seal.', 'Inscriptions hold the key to breaking phase wards.', 'A fellow delver watches your stride ahead.', 'The final chamber opens below.'], hintTemplate: 'My lantern glimpsed a carved stele awaiting discovery' }
            },
            rival: {
                name: 'Corin Nightblade',
                title: 'Rival Reliquary Delver',
                motive: `Racing into ${title} to claim ${relicName} first.`,
                greeting: 'Careful around the blind corners — two seekers share one narrow stair.',
                allyLine: 'You carry yourself well. Let us cover each other past Act IV.',
                tradeLine: 'A fair trade keeps both lanterns lit.',
                spareLine: 'Mercy below the flagstones is rare enough to remember.',
                betrayLine: 'Then draw steel and settle it right here!',
                act4AllyShout: 'Holding your flank! Push through to the core!',
                act4AmbushTaunt: 'End of the road, rival — let’s settle the score!',
                cacheNote: 'Left supplies hidden by the arch before pushing ahead. — Corin'
            },
            acts: actsRaw.map((a, i) => makeAct(
                a.act || ['I', 'II', 'III', 'IV', 'V'][i],
                cleanStr(a.title || `Act ${i + 1}`, `Act ${i + 1}`, 48),
                cleanStr(a.lens || a.subtitle || 'Depths Unfolding', 'Depths Unfolding', 64),
                cleanStr(a.banner || 'Stone trembles deeper down.', 'Stone trembles.', 140),
                cleanStr(guards[i] || (i === 4 ? nemName : `Guardian of Act ${i + 1}`), `Guardian ${i + 1}`, 48),
                i === 4 ? cleanStr(ws.nemesisTaunt || `${nemName}: Turn back or fall!`, '', 120) : 'Stand and face the seal!',
                'Silence settles across cleared stone.'
            )),
            loreTablets: [
                { id: 'proc_1', title: 'Stone Record I', text: `Long before ${title} closed, ${nemName} forged wards fed by ancient fear.`, clue: 'Part I deciphered.' },
                { id: 'proc_2', title: 'Vault Marginalia II', text: 'Fire ignites oil slicks while cold stills molten rock briefly.', clue: 'Use environment reactions.' },
                { id: 'proc_3', title: 'Cipher Fragment III', text: `Three glyphs spell the secret seal-breaker: "${trueName}".`, clue: `True Name unlocked: ${trueName}.` },
                { id: 'proc_4', title: 'Delver’s Chalk Note IV', text: 'Your rival passed this way only hours earlier, bound toward Act IV.', clue: 'Rival trails ahead.' },
                { id: 'proc_5', title: 'Deep Sanctum Verse V', text: 'Speaking a tyrant’s true name splits their second ward wide open.', clue: 'Use [N] vs Nemesis.' },
                { id: 'proc_6', title: 'Closing Vow VI', text: `All realms remember whether mercy or iron opened ${relicName}.`, clue: 'Choices shape the end.' }
            ],
            nemesis: {
                name: nemName,
                title: 'Overlord of the Depths',
                origin: `Sovereign of ${title}`,
                trueName,
                weaknessKey: 'shatter_ward',
                weaknessDesc: 'Speaking the forgotten True Name pierces their Phase Ward and staggers them.',
                whispers: [
                    `${nemName}: "One servant falls — yet my deeper wards still hold!"`,
                    `${nemName}: "Come deeper into ${title}; let us measure your steel at last."`,
                    `${nemName}: "My inner gate lies open. Step onto the final stone!"`
                ],
                phase2Taunt: cleanStr(ws.nemesisTaunt || `Behold the true power of ${nemName}!`, '', 140),
                phase3Taunt: `${nemName}: "Neither of us leaves until the stone settles!"`,
                trueNameStaggerLine: `${nemName} staggers violently as the True Name breaks their ward!`
            },
            shrineDilemmas: [
                makeDilemma('proc_d1', 'Altar of Divided Flame', 'Two lanterns flicker beside an engraved basin.', [
                    { label: 'Claim the Fiery Edge (+2 Power, +1 Heat)', style: 'ambition', effectKey: 'power_surge', outcomeText: 'Embers crown your weapon while dark eyes stir.' },
                    { label: 'Tend the Fading Flame (+18 HP, +Tablet Clue)', style: 'mercy', effectKey: 'mercy_heal', outcomeText: 'Warmth restores vitality and uncovers hidden script.' },
                    { label: 'Attune Flame to Your Origin (Aspect Boon)', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'An Aspect Boon crystallizes cleanly.' }
                ]),
                makeDilemma('proc_d2', 'Cracked Oath-Pillar', 'An iron seal binds leftover supplies to old prayers.', [
                    { label: 'Shatter Seal for Edge (+2 Enchant, -10 HP)', style: 'ambition', effectKey: 'blood_temper', outcomeText: 'Sharp splinters test your grip while tempering your blade.' },
                    { label: 'Trace the Seal Gently (+20 Vitality)', style: 'mercy', effectKey: 'steadfast_ward', outcomeText: 'Quiet armor resilience wraps your shoulders.' },
                    { label: 'Bind Seal to Your Bloodline', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'A Chimera Boon answers your touch.' }
                ]),
                makeDilemma('proc_d3', 'Threshold Censer', 'Golden ash fills an ancient pedestal before the deep vaults.', [
                    { label: 'Take the Gilded Offerings (+40 Gold, Rouse Vault)', style: 'ambition', effectKey: 'fortune_wake', outcomeText: 'Coins tumble free as distant footsteps answer.' },
                    { label: 'Purify the Sanctum Air (Full Restore)', style: 'mercy', effectKey: 'full_restore', outcomeText: 'Pure breeze washes out poison and wounds.' },
                    { label: 'Consume the Censer Spark', style: 'avatar', effectKey: 'avatar_boon', outcomeText: 'You unleash hidden Aspect mastery.' }
                ])
            ],
            epilogueSeeds: {
                victory: `Peace settled over ${title} as ${relicName} returned to daylight.`,
                fallen: `${title} kept its secrets beneath unbroken stone.`,
                alliedRival: 'A steadfast rival stood watch beside the recovered relic.',
                hostileRival: 'Rivalry stayed carved deep into the vault walls.',
                trueNameUsed: `The spoken True Name ${trueName} echoed into myth.`,
                highHeat: 'Sworn pacts left dark rumors flickering after the triumph.'
            }
        };
    }

    function sanitizeStoryBible(raw, fallbackBp = {}) {
        const fb = buildProceduralStoryBible(fallbackBp);
        if (!raw || typeof raw !== 'object') return fb;
        const out = JSON.parse(JSON.stringify(fb));
        if (raw.moduleId) out.moduleId = cleanStr(raw.moduleId, '', 40);
        if (raw.title) out.title = cleanStr(raw.title, fb.title, 64);
        if (raw.subtitle) out.subtitle = cleanStr(raw.subtitle, fb.subtitle, 96);
        if (raw.premise) out.premise = cleanStr(raw.premise, fb.premise, 220);
        if (raw.prologue) out.prologue = cleanStr(raw.prologue, fb.prologue, 260);
        if (raw.lorekeeper && typeof raw.lorekeeper === 'object') {
            out.lorekeeper.name = cleanStr(raw.lorekeeper.name, fb.lorekeeper.name, 48);
            out.lorekeeper.title = cleanStr(raw.lorekeeper.title, fb.lorekeeper.title, 64);
            if (raw.lorekeeper.tradition) out.lorekeeper.tradition = cleanStr(raw.lorekeeper.tradition, fb.lorekeeper.tradition, 24);
            if (raw.lorekeeper.tone) out.lorekeeper.tone = cleanStr(raw.lorekeeper.tone, fb.lorekeeper.tone, 140);
            if (raw.lorekeeper.edgeVoiceHint) out.lorekeeper.edgeVoiceHint = cleanStr(raw.lorekeeper.edgeVoiceHint, 'en-GB-RyanNeural', 36);
        }
        if (raw.relic && typeof raw.relic === 'object') {
            out.relic.name = cleanStr(raw.relic.name, fb.relic.name, 64);
            out.relic.lore = cleanStr(raw.relic.lore, fb.relic.lore, 180);
        }
        if (raw.rival && typeof raw.rival === 'object') {
            for (const k of ['name', 'title', 'motive', 'greeting', 'allyLine', 'tradeLine', 'spareLine', 'betrayLine', 'act4AllyShout', 'act4AmbushTaunt', 'cacheNote']) {
                if (raw.rival[k]) out.rival[k] = cleanStr(raw.rival[k], fb.rival[k], 140);
            }
        }
        if (raw.nemesis && typeof raw.nemesis === 'object') {
            for (const k of ['name', 'title', 'origin', 'trueName', 'weaknessKey', 'weaknessDesc', 'phase2Taunt', 'phase3Taunt', 'trueNameStaggerLine']) {
                if (raw.nemesis[k]) out.nemesis[k] = cleanStr(raw.nemesis[k], fb.nemesis[k], 140);
            }
            if (Array.isArray(raw.nemesis.whispers)) {
                out.nemesis.whispers = [0, 1, 2].map(i => cleanStr(raw.nemesis.whispers[i], fb.nemesis.whispers[i], 140));
            }
        }
        if (Array.isArray(raw.acts) && raw.acts.length === 5) {
            out.acts = raw.acts.map((a, i) => makeAct(
                cleanStr((a && a.act) || ['I', 'II', 'III', 'IV', 'V'][i], 'I', 6),
                cleanStr(a && a.title, fb.acts[i].title, 48),
                cleanStr(a && a.subtitle, fb.acts[i].subtitle, 80),
                cleanStr(a && a.omen, fb.acts[i].omen, 140),
                cleanStr(a && a.guardianName, fb.acts[i].guardianName, 48),
                cleanStr(a && a.guardianIntro, fb.acts[i].guardianIntro, 110),
                cleanStr(a && a.guardianEpitaph, fb.acts[i].guardianEpitaph, 110)
            ));
        }
        if (Array.isArray(raw.loreTablets) && raw.loreTablets.length > 0) {
            out.loreTablets = fb.loreTablets.map((def, i) => {
                const t = raw.loreTablets[i] || {};
                return {
                    id: cleanStr(t.id || def.id, def.id, 32),
                    title: cleanStr(t.title, def.title, 56),
                    text: cleanStr(t.text, def.text, 220),
                    clue: cleanStr(t.clue, def.clue, 96)
                };
            });
        }
        if (Array.isArray(raw.shrineDilemmas) && raw.shrineDilemmas.length > 0) {
            out.shrineDilemmas = fb.shrineDilemmas.map((def, i) => {
                const d = raw.shrineDilemmas[i] || {};
                const choices = Array.isArray(d.choices) && d.choices.length === 3
                    ? d.choices.map((c, ci) => ({
                        label: cleanStr(c && c.label, def.choices[ci].label, 80),
                        style: cleanStr(c && c.style, def.choices[ci].style, 20),
                        effectKey: cleanStr(c && c.effectKey, def.choices[ci].effectKey, 24),
                        outcomeText: cleanStr(c && c.outcomeText, def.choices[ci].outcomeText, 140)
                    }))
                    : def.choices;
                return makeDilemma(def.id, cleanStr(d.title, def.title, 56), cleanStr(d.vignette, def.vignette, 180), choices);
            });
        }
        if (raw.townCast && typeof raw.townCast === 'object') {
            if (raw.townCast.elder) {
                out.townCast.elder.name = cleanStr(raw.townCast.elder.name, fb.townCast.elder.name, 40);
                if (raw.townCast.elder.roleTitle) out.townCast.elder.roleTitle = cleanStr(raw.townCast.elder.roleTitle, fb.townCast.elder.roleTitle, 48);
                if (Array.isArray(raw.townCast.elder.linesByAct) && raw.townCast.elder.linesByAct.length === 5) {
                    out.townCast.elder.linesByAct = raw.townCast.elder.linesByAct.map((l, i) => cleanStr(l, fb.townCast.elder.linesByAct[i], 200));
                }
            }
            for (const role of ['quartermaster', 'smith', 'seer']) {
                if (raw.townCast[role] && typeof raw.townCast[role] === 'object') {
                    if (raw.townCast[role].name) out.townCast[role].name = cleanStr(raw.townCast[role].name, fb.townCast[role].name, 40);
                    if (raw.townCast[role].greeting) out.townCast[role].greeting = cleanStr(raw.townCast[role].greeting, fb.townCast[role].greeting, 160);
                }
            }
        }
        return out;
    }

    function composeDeterministicEpilogue(runData = {}, storyBible = null) {
        const sb = sanitizeStoryBible(storyBible, { title: runData.worldTitle, nemesisName: runData.nemesisName });
        const heroName = cleanStr(runData.heroName || 'The Wanderer', 'The Wanderer', 32);
        const heroDesc = cleanStr(runData.heroDesc || runData.avatarId || 'Adventurer', 'Adventurer', 48);
        const winner = Boolean(runData.winner);
        const maxDepth = Math.max(1, Number(runData.depth) || 1);
        const slainCount = Array.isArray(runData.slainActs) ? runData.slainActs.length : 0;
        const rivalSt = cleanStr(runData.rivalState || 'unmet', 'unmet', 24);
        const tablets = Math.max(0, Number(runData.tabletsCount) || 0);
        const dilemmas = Array.isArray(runData.dilemmas) ? runData.dilemmas : [];
        const heat = Math.max(0, Number(runData.pactHeat) || 0);

        const p1 = winner
            ? `${heroName} (${heroDesc}) emerged victorious from ${sb.title}, sealing the fate of ${sb.nemesis.name} across ${maxDepth} perilous depths and reclaiming ${sb.relic.name}.`
            : `${heroName} (${heroDesc}) fell upon Floor ${maxDepth} of ${sb.title}, felled by ${cleanStr(runData.cause || 'the crushing dark', 'the dark', 64)} after overcoming ${slainCount} Act Guardians.`;

        const rivalClause = rivalSt === 'allied'
            ? (sb.epilogueSeeds.alliedRival || `${sb.rival.name} fought shoulder to shoulder beside the final gate.`)
            : (rivalSt === 'hostile' || rivalSt === 'slain'
                ? (sb.epilogueSeeds.hostileRival || `${sb.rival.name} clashed with ${heroName} beneath the vault stones.`)
                : `${sb.rival.name} vanished back into the uncharted corridors of ${sb.title}.`);

        const loreClause = runData.trueNameInvoked
            ? (sb.epilogueSeeds.trueNameUsed || `Deciphering ${tablets} steles unveiled the True Name ${sb.nemesis.trueName}, shattering the final ward.`)
            : `Of six ancient stone steles, ${tablets} were inscribed into Sanctuary's Codex.`;

        const dilemmaClause = dilemmas.length > 0
            ? `At ${dilemmas.length} Crossroads Shrines, ${heroName}'s choices (${dilemmas.slice(0, 3).map(d => cleanStr(d.choiceLabel || d.style || 'fateful', '', 32)).join(', ')}) echoed across the world's memory.`
            : `No Crossroads Shrines were swayed during the hurried descent.`;

        const p2 = `${rivalClause} ${loreClause} ${dilemmaClause}`;
        const p3 = (winner ? sb.epilogueSeeds.victory : sb.epilogueSeeds.fallen)
            + (heat >= 3 ? ` ${sb.epilogueSeeds.highHeat || ''}` : '');

        return {
            source: 'deterministic',
            title: winner ? `Chronicle of Triumph — ${sb.title}` : `Epitaph Beneath ${sb.title}`,
            epitaph: winner
                ? `${heroName} mastered ${sb.title} (${sb.lorekeeper.name})`
                : `Here fell ${heroName} on Floor ${maxDepth} of ${sb.title}`,
            badge: winner ? 'VICTORY CHRONICLE' : 'FALLEN MYTH',
            paragraphs: [p1, p2, p3.trim()]
        };
    }

    return {
        FLAGSHIP_STORY_MODULES,
        getFlagshipModule,
        buildProceduralStoryBible,
        sanitizeStoryBible,
        composeDeterministicEpilogue
    };
});
