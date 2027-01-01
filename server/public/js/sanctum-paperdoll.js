/**
 * sanctum-paperdoll.js — Live 3D Equipped Hero Studio (Single-Renderer setScissor Pass)
 *
 * Renders the hero's authentic 3D class/race GLB on an obsidian-and-brass sanctum pedestal
 * using the active Dungeon3D WebGLRenderer inside an isolated THREE.Scene + PerspectiveCamera
 * scissored directly into #sanctum-paperdoll-stage. Zero extra WebGL contexts, zero main-scene bloat.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.SanctumPaperdoll = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
    'use strict';

    const HERO_MODEL_PATHS = Object.freeze({
        dwarf: '/assets/models/monsters/bestiary/dwarf.glb',
        dark_elf: '/assets/models/monsters/bestiary/dark_elf_warrior.glb',
        sorceress: '/assets/models/monsters/bestiary/sorceress.glb',
        valkyrie: '/assets/models/characters/valkyrie.glb',
        samurai: '/assets/models/monsters/bestiary/samurai_red_mask.glb',
        priest: '/assets/models/characters/priest.glb',
        rogue: '/assets/models/characters/rogue.glb',
        ranger: '/assets/models/characters/ranger.glb',
        guard: '/assets/models/characters/guard.glb'
    });

    const HERO_HEIGHTS = Object.freeze({
        dwarf: 1.44,
        dark_elf: 1.82,
        sorceress: 1.72,
        valkyrie: 1.76,
        samurai: 1.80,
        priest: 1.75,
        rogue: 1.72,
        ranger: 1.76,
        guard: 1.78
    });

    const SLOT_DEFAULTS = Object.freeze({
        melee: 0.92,
        bow: 1.05,
        shield: 0.72,
        light: 0.48,
        head: 0.28,
        crown: 0.24,
        cloak: 1.02,
        backpack: 0.56,
        relic: 0.16
    });

    function getThree() { return (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null); }
    function getRegistry() { return (root && root.MASTER_ITEM_REGISTRY) || null; }
    function getItemSheet() { return (root && root.ItemSheet) || null; }
    function resolveAssetUrl(u) {
        return (typeof root !== 'undefined' && typeof root.__assetUrl === 'function') ? root.__assetUrl(u) : u;
    }

    function detectArmorTier(name) {
        const s = String(name || '').toLowerCase();
        if (/\b(dragon|DSM|dragon scale)\b/i.test(s)) return 'dragon';
        if (/\bmithril\b/i.test(s)) return 'mithril';
        if (/\b(plate|full plate|adamantite|cuirass|brigandine|banded)\b/i.test(s)) return 'plate';
        if (/\b(chain|hauberk|scale|ring mail)\b/i.test(s)) return 'chain';
        if (/\b(leather|studded|troll hide|hide)\b/i.test(s)) return 'leather';
        if (/\b(robe|silk|cloth|cloak|shirt)\b/i.test(s)) return 'robe';
        return 'none';
    }

    function resolveHeroArchetype(player, realm) {
        const p = player || {};
        const race = String(p.race || p.subrace || '').toLowerCase();
        const cls = String(p.class || p.klass || p.job || '').toLowerCase();
        const sex = String(p.gender || p.sex || '').toLowerCase();
        const isFemale = sex === 'f' || sex === 'female' || Boolean(p.isFemale);
        const r = String(realm || p.realm || 'angband').toLowerCase();

        if (/\b(dwarf|duergar|naugrim|gnome|kobold|deep dwarf)\b/.test(race)) return 'dwarf';
        if (/\b(dark[- ]elf|deep[- ]elf|drow|glamhoth)\b/.test(race)) return 'dark_elf';
        if (/\b(samurai|ronin|ninja|shinobi|monk|swordmaster|kensei)\b/.test(cls)) return 'samurai';
        if (isFemale && /\b(mage|wizard|sorcer\w*|witch|enchant\w*|priest\w*|cleric|druid|necromanc\w*|mystic|shaman|healer|tourist|conjurer|summoner|elementalist|staff weaver)\b/.test(cls)) return 'sorceress';
        if (/\b(sorceress|witch|enchantress|priestess)\b/.test(cls)) return 'sorceress';
        if (isFemale || /\b(valkyrie)\b/.test(cls)) {
            return /\b(rogue|thief|assassin)\b/.test(cls) ? 'rogue' : 'valkyrie';
        }
        if (/\b(mage|wizard|sorcer\w*|priest|cleric|druid|necromanc\w*|mystic|shaman|healer|high-mage|chaos-warrior|conjurer|summoner|elementalist|warlock|arcanist|staff weaver)\b/.test(cls)) return 'priest';
        if (/\b(rogue|thief|assassin|tourist|bard)\b/.test(cls) || /\b(hobbit|halfling|spriggan)\b/.test(race)) return 'rogue';
        if (/\b(ranger|archer|hunter)\b/.test(cls) || /\b(elf|elven|high-elf|wood-elf|noldor|sindar)\b/.test(race)) return 'ranger';
        if (r === 'hengband' && /\b(warrior|berserker)\b/.test(cls) && /oni|samurai/i.test(race)) return 'samurai';
        return 'guard';
    }

    function resolveItemUrl(item, realm) {
        if (!item) return null;
        const reg = getRegistry();
        if (!reg || !reg.POLYHAVEN_ITEM_GLTF_PATHS) return null;
        const res = typeof reg.resolveItem === 'function' ? reg.resolveItem(item, item.glyph, realm) : null;
        const k = (res && (res.heldKey || res.floorKey)) || null;
        const heldSpec = (k && typeof reg.getHeldCanonicalSpec === 'function')
            ? reg.getHeldCanonicalSpec(k)
            : ((k && reg.HELD_CANONICAL_SPECS && reg.HELD_CANONICAL_SPECS[k]) || null);
        return (k && reg.POLYHAVEN_ITEM_GLTF_PATHS[k]) ? { url: reg.POLYHAVEN_ITEM_GLTF_PATHS[k], key: k, heldSpec, subType: res.subType, category: res.category } : null;
    }

    function fallbackEquipCategory(it, nm) {
        const g = String((it && it.glyph) || '');
        const s = String(nm || '').toLowerCase();
        if (g === '}' || /\b(bow|sling|crossbow|xbow)\b/.test(s)) return 'bow';
        if (g === '|' || g === '\\' || g === ')' || g === '/' || /\b(sword|blade|rapier|scimitar|katana|dagger|scalpel|axe|mace|hammer|spear|pike|trident|glaive|halberd|quarterstaff|wizardstaff|staff|whip|bullwhip|scourge|flail|morningstar|club|pick|mattock)\b/.test(s)) return 'melee';
        if (g === '~' || /\b(lantern|torch|phial|lamp|star)\b/.test(s)) return 'light';
        if (/\b(shield|buckler)\b/.test(s)) return 'shield';
        if (/\b(helm|crown|cap|hat|circlet|diadem)\b/.test(s)) return 'head';
        if (/\b(cloak|mantle)\b/.test(s)) return 'cloak';
        if (g === '[' || /\b(mail|plate|armor|armour|robe|leather)\b/.test(s)) return 'body';
        if (g === '"' || /\b(amulet|necklace|torc)\b/.test(s)) return 'amulet';
        if (g === '=' || /\bring\b/.test(s)) return 'ring';
        return null;
    }

    function resolveHeroSpec(player, realm) {
        const r = String(realm || (player && player.realm) || 'angband').toLowerCase();
        const archetype = resolveHeroArchetype(player, r);
        const eq = Array.isArray(player && player.equipment) ? player.equipment : (Array.isArray(player && player.equip) ? player.equip : []);
        const inv = Array.isArray(player && player.inventory) ? player.inventory : (Array.isArray(player && player.inv) ? player.inv : []);
        const sheet = getItemSheet();

        let meleeItem = null, bowItem = null, shieldItem = null, lightItem = null;
        let headItem = null, cloakItem = null, bodyItem = null, amuletItem = null;
        let ringCount = 0;

        for (let i = 0; i < eq.length; i++) {
            const it = eq[i];
            if (!it) continue;
            const nm = String(it.name || it.dname || it.label || '');
            if (!nm || /^\((?:nothing|none|empty)\)$/i.test(nm.trim())) continue;
            const cat = (sheet && typeof sheet.resolveEquipSlotCategory === 'function')
                ? sheet.resolveEquipSlotCategory(it, nm, r)
                : fallbackEquipCategory(it, nm);
            if (cat === 'melee' && !meleeItem) meleeItem = it;
            else if (cat === 'bow' && !bowItem) bowItem = it;
            else if (cat === 'shield' && !shieldItem) shieldItem = it;
            else if (cat === 'light' && !lightItem) lightItem = it;
            else if (cat === 'head' && !headItem) headItem = it;
            else if (cat === 'cloak' && !cloakItem) cloakItem = it;
            else if (cat === 'body' && !bodyItem) bodyItem = it;
            else if (cat === 'amulet' && !amuletItem) amuletItem = it;
            else if (cat === 'ring') ringCount++;
        }

        const rightSrc = meleeItem || bowItem;
        const leftSrc = shieldItem || lightItem;
        const rightResolved = resolveItemUrl(rightSrc, r);
        const leftResolved = resolveItemUrl(leftSrc, r);
        const headResolved = headItem ? (
            /\b(crown|circlet|diadem|coronet)\b/i.test(String(headItem.name || ''))
                ? { url: '/assets/models/items/crown_royal.glb', isCrown: true, name: headItem.name }
                : { url: '/assets/models/items/iron_helmet.glb', isCrown: false, name: headItem.name }
        ) : null;

        let backSpec = null;
        if (cloakItem) {
            backSpec = { url: '/assets/models/items/wool_cape.glb', isPack: false, name: cloakItem.name };
        } else {
            const packIt = inv.find((x) => x && /\b(backpack|knapsack|rucksack|bag of holding|oilskin sack)\b/i.test(String(x.name || '')));
            if (packIt || inv.length >= 6) {
                backSpec = { url: '/assets/models/items/adventurer_pack.glb', isPack: true, name: packIt ? packIt.name : 'Adventurer Pack' };
            }
        }

        const equipSig = eq.map((x) => (x && (x.name || x.dname || '')) || '').join('|');
        const sig = `${r}:${archetype}:${equipSig}:pack=${backSpec ? (backSpec.isPack ? '1' : 'c') : '0'}`;

        return {
            sig,
            realm: r,
            archetype,
            heroGlb: HERO_MODEL_PATHS[archetype] || HERO_MODEL_PATHS.guard,
            targetH: HERO_HEIGHTS[archetype] || 1.75,
            rightHand: rightResolved ? Object.assign({ name: rightSrc.name || rightSrc.label || '', isBow: rightSrc === bowItem }, rightResolved) : null,
            leftHand: leftResolved ? Object.assign({ name: leftSrc.name || leftSrc.label || '', isLight: leftSrc === lightItem }, leftResolved) : null,
            head: headResolved,
            back: backSpec,
            hasAmulet: Boolean(amuletItem),
            ringCount,
            armorTier: detectArmorTier(bodyItem && bodyItem.name),
            bodyName: bodyItem ? (bodyItem.name || '') : ''
        };
    }

    // Isolated Studio Renderer State (single WebGLRenderer setScissor pass)
    let _active = false;
    let _stageEl = null;
    let _studioScene = null;
    let _studioCamera = null;
    let _heroPivot = null;
    let _pedestalGroup = null;
    let _mixer = null;
    const CAMERA_PRESETS = Object.freeze({
        full: Object.freeze({ zoom: 1.0, camY: 1.06, lookY: 0.94 }),
        upper: Object.freeze({ zoom: 0.72, camY: 1.42, lookY: 1.28 }),
        bust: Object.freeze({ zoom: 0.72, camY: 1.42, lookY: 1.28 }),
        head: Object.freeze({ zoom: 0.58, camY: 1.60, lookY: 1.52 }),
        closeup: Object.freeze({ zoom: 0.58, camY: 1.60, lookY: 1.52 }),
        hands: Object.freeze({ zoom: 0.74, camY: 1.12, lookY: 1.00 }),
        feet: Object.freeze({ zoom: 0.72, camY: 0.46, lookY: 0.34 })
    });

    let _yaw = 0.28;
    let _zoom = 1.0;
    let _camPreset = 'full';
    let _camCurY = 1.06;
    let _camCurZ = 3.55;
    let _lookCurY = 0.94;
    let _camInit = false;
    let _dragging = false;
    let _dragX = 0;
    let _pulseTimer = 0;
    let _rimLight = null;
    let _torchLight = null;
    let _currentSig = '';
    let _loadSeq = 0;
    let _currentHeroRoot = null;
    const _attachNodes = [];
    const _boneTrackers = [];
    const _ownedDisposables = [];
    const _heroDisposables = [];
    const _glbSceneCache = new Map();
    const _glbPromiseCache = new Map();
    let _boundStageEl = null;
    let _scratchScissor = null;
    let _scratchViewport = null;
    let _scratchClearColor = null;
    let _studioClearColor = null;
    let _tmpBoneVec = null;

    function mkColor(T, cssHex, numHex) {
        if (!T || typeof T.Color !== 'function') return null;
        const c = new T.Color(numHex);
        if (typeof c.setStyle === 'function') c.setStyle(cssHex);
        return c;
    }
    function isReducedMotion() {
        try {
            if (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('yasd-reduced-motion')) return true;
            if (typeof localStorage !== 'undefined' && localStorage.getItem('yasd3d_reduced_motion') === 'on') return true;
        } catch (_) {}
        return false;
    }

    function normBoneKey(name) {
        return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function findBoneMap(obj) {
        const map = new Map();
        if (!obj || typeof obj.traverse !== 'function') return map;
        obj.traverse((n) => {
            const nk = normBoneKey(n.name);
            if (nk && (n.isBone || nk.includes('mixamorig') || /^(hand|righthand|lefthand|head|spine2|hips)/.test(nk))) {
                if (!map.has(nk)) map.set(nk, n);
            }
        });
        return map;
    }

    function pickBone(boneMap, candidates) {
        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            if (boneMap.has(c)) return boneMap.get(c);
            for (const [k, v] of boneMap.entries()) {
                if (k.endsWith(c)) return v;
            }
        }
        return null;
    }

    function loadGlbEntry(d3d, url) {
        if (!url) return Promise.resolve(null);
        if (_glbSceneCache.has(url)) return Promise.resolve(_glbSceneCache.get(url));
        if (_glbPromiseCache.has(url)) return _glbPromiseCache.get(url);
        const loader = (d3d && typeof d3d._getGltfLoader === 'function') ? d3d._getGltfLoader() : null;
        if (!loader || typeof loader.load !== 'function') return Promise.resolve(null);
        const p = Promise.resolve().then(() => {
            const v2p = (root && root.Dungeon3DV2Pipeline) || null;
            return (v2p && typeof v2p.resolveGlbUrlAsync === 'function')
                ? v2p.resolveGlbUrlAsync(d3d, url)
                : resolveAssetUrl(url);
        }).then((resolvedUrl) => new Promise((resolve) => {
            loader.load(resolvedUrl, (gltf) => {
                const sc = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
                if (!sc) {
                    _glbPromiseCache.delete(url);
                    resolve(null);
                    return;
                }
                const entry = { scene: sc, animations: Array.isArray(gltf.animations) ? gltf.animations : [] };
                _glbSceneCache.set(url, entry);
                _glbPromiseCache.delete(url);
                resolve(entry);
            }, undefined, () => {
                _glbPromiseCache.delete(url);
                resolve(null);
            });
        })).catch(() => {
            _glbPromiseCache.delete(url);
            return null;
        });
        _glbPromiseCache.set(url, p);
        return p;
    }

    function mkStudioDarkColor(T) {
        if (!T || typeof T.Color !== 'function') return null;
        const c = new T.Color(0x0c1017);
        if (T.IS_THREE_V2 && typeof c.setRGB === 'function') {
            c.setRGB(0.0022, 0.0033, 0.0068);
        } else if (typeof c.setStyle === 'function') {
            c.setStyle('#0c1017');
        }
        return c;
    }

    function ensureStudioScene(T) {
        if (_studioScene && _studioCamera && _heroPivot) return true;
        if (!T) return false;
        _studioScene = new T.Scene();
        _studioClearColor = mkStudioDarkColor(T);
        _studioScene.background = _studioClearColor;

        _studioCamera = new T.PerspectiveCamera(34, 1.0, 0.1, 25);
        _studioCamera.position.set(0, 1.06, 3.55);
        _studioCamera.lookAt(0, 0.94, 0);
        _camCurY = 1.06;
        _camCurZ = 3.55;
        _lookCurY = 0.94;
        _camInit = true;

        const hemi = new T.HemisphereLight(0x8aa2c8, 0x10141c, 0.95);
        const key = new T.DirectionalLight(0xffe4b5, 2.35);
        key.position.set(2.1, 3.5, 2.8);
        const rim = new T.DirectionalLight(0xd4a458, 1.25);
        rim.position.set(-2.3, 2.3, -2.2);
        _rimLight = rim;

        const torch = new T.PointLight(0xffaa44, 0.0, 4.5, 1.6);
        torch.position.set(0.55, 1.05, 0.55);
        _torchLight = torch;

        _studioScene.add(hemi, key, rim, torch);

        if (typeof T.CylinderGeometry === 'function') {
            const bgGeo = (typeof T.PlaneGeometry === 'function')
                ? new T.PlaneGeometry(7.2, 7.6)
                : new T.CylinderGeometry(3.6, 3.6, 5.8, 24, 1, true, Math.PI * 0.65, Math.PI * 0.70);
            const bgMat = (typeof T.MeshBasicMaterial === 'function')
                ? new T.MeshBasicMaterial({ color: mkStudioDarkColor(T) || 0x0c1017, toneMapped: false })
                : new T.MeshStandardMaterial({
                    color: mkStudioDarkColor(T) || 0x0c1017,
                    roughness: 1.0,
                    metalness: 0.0
                });
            const bgMesh = new T.Mesh(bgGeo, bgMat);
            bgMesh.position.set(0, 1.4, -1.85);
            _studioScene.add(bgMesh);
            _ownedDisposables.push(bgGeo, bgMat);
        }

        _pedestalGroup = new T.Group();
        const baseGeo = new T.CylinderGeometry(0.50, 0.58, 0.12, 32);
        const baseMat = new T.MeshStandardMaterial({
            color: mkColor(T, '#12161f', 0x12161f) || 0x12161f,
            roughness: 0.58,
            metalness: 0.34,
            envMapIntensity: 0.25
        });
        const baseMesh = new T.Mesh(baseGeo, baseMat);
        baseMesh.position.y = 0.06;

        const ringGeo = new T.TorusGeometry(0.51, 0.018, 10, 48);
        const ringMat = new T.MeshStandardMaterial({
            color: mkColor(T, '#c8a253', 0xc8a253) || 0xc8a253,
            roughness: 0.32,
            metalness: 0.86,
            emissive: mkColor(T, '#3b2a08', 0x3b2a08) || 0x3b2a08,
            emissiveIntensity: 0.28,
            envMapIntensity: 0.25
        });
        const ringMesh = new T.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI * 0.5;
        ringMesh.position.y = 0.118;

        const innerRingGeo = new T.TorusGeometry(0.36, 0.009, 8, 40);
        const innerRingMesh = new T.Mesh(innerRingGeo, ringMat);
        innerRingMesh.rotation.x = Math.PI * 0.5;
        innerRingMesh.position.y = 0.123;

        _pedestalGroup.add(baseMesh, ringMesh, innerRingMesh);
        _ownedDisposables.push(baseGeo, baseMat, ringGeo, innerRingGeo, ringMat);
        _studioScene.add(_pedestalGroup);

        _heroPivot = new T.Group();
        _heroPivot.position.y = 0.12;
        _studioScene.add(_heroPivot);
        return true;
    }

    function clearCurrentHero() {
        if (_mixer) {
            try { _mixer.stopAllAction(); } catch (_) {}
            _mixer = null;
        }
        _boneTrackers.length = 0;
        while (_attachNodes.length > 0) {
            const node = _attachNodes.pop();
            if (node && node.parent) node.parent.remove(node);
        }
        if (_heroPivot && _currentHeroRoot) {
            _heroPivot.remove(_currentHeroRoot);
        }
        while (_heroDisposables.length > 0) {
            const d = _heroDisposables.pop();
            if (d && typeof d.dispose === 'function') { try { d.dispose(); } catch (_) {} }
        }
        _currentHeroRoot = null;
    }

    function applyArmorMaterialAccent(heroRoot, armorTier, T) {
        if (!heroRoot || !heroRoot.traverse || !armorTier || armorTier === 'none') return;
        const metalMap = { dragon: 0.58, mithril: 0.78, plate: 0.72, chain: 0.52, leather: 0.08, robe: 0.04 };
        const roughMap = { dragon: 0.32, mithril: 0.22, plate: 0.28, chain: 0.42, leather: 0.74, robe: 0.88 };
        const tintHexMap = { dragon: 0x8f322a, mithril: 0xc2e2ff, plate: 0xd0d8e2, chain: 0x8d97a6, leather: 0x7a5436, robe: 0x3b445e };
        const tintBlendMap = { dragon: 0.42, mithril: 0.36, plate: 0.14, chain: 0.22, leather: 0.44, robe: 0.38 };
        const mVal = metalMap[armorTier] ?? 0.35;
        const rVal = roughMap[armorTier] ?? 0.55;
        const tintCol = (T && typeof T.Color === 'function' && tintHexMap[armorTier]) ? new T.Color(tintHexMap[armorTier]) : null;
        const tintAmt = tintBlendMap[armorTier] || 0;
        heroRoot.traverse((c) => {
            if (!c.isMesh || !c.material) return;
            const origMat = c.material;
            const patchOne = (m) => {
                if (!m) return m;
                const matName = String(m.name || '');
                const tag = `${c.name || ''} ${matName}`.toLowerCase();
                if (/skin|face|head|hair|eye|flesh|beard|brow|lip|mouth|hand|body_skin/.test(tag)) return m;
                const cloneMat = typeof m.clone === 'function' ? m.clone() : m;
                cloneMat.metalness = Math.min(0.84, Math.max(Number(cloneMat.metalness) || 0, mVal * 0.75));
                cloneMat.roughness = rVal;
                if (tintCol && tintAmt > 0 && cloneMat.color && typeof cloneMat.color.lerp === 'function') cloneMat.color.lerp(tintCol, tintAmt);
                if (cloneMat !== m) _heroDisposables.push(cloneMat);
                return cloneMat;
            };
            c.material = Array.isArray(origMat) ? origMat.map(patchOne) : patchOne(origMat);
        });
    }

    function buildNormalizedProp(T, scene, targetSpan, mode, heldSpec) {
        const wrap = new T.Group();
        const clone = scene.clone(true);
        if (heldSpec && heldSpec.kind === 'openMmoX') {
            if (typeof T.Matrix4 === 'function' && typeof T.Vector3 === 'function' && clone.quaternion && typeof clone.quaternion.setFromRotationMatrix === 'function') {
                const basis = new T.Matrix4().makeBasis(new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1), new T.Vector3(1, 0, 0));
                clone.quaternion.setFromRotationMatrix(basis);
            } else if (clone.rotation) {
                clone.rotation.z = Math.PI * 0.5;
            }
        } else if (heldSpec && clone.rotation) {
            clone.rotation.set(heldSpec.rotX || 0, heldSpec.rotY || 0, heldSpec.rotZ || 0);
        }
        wrap.add(clone);
        wrap.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(clone);
        const sz = new T.Vector3();
        const ctr = new T.Vector3();
        box.getSize(sz);
        box.getCenter(ctr);
        const effSpan = (heldSpec && Number.isFinite(heldSpec.span)) ? Math.min(1.35, Math.max(0.32, heldSpec.span)) : targetSpan;
        const dim = mode === 'width' ? Math.max(0.01, sz.x, sz.z) : Math.max(0.01, sz.y, sz.x * 0.5, sz.z * 0.5);
        const s = effSpan / dim;
        clone.scale.multiplyScalar(s);
        wrap.updateMatrixWorld(true);
        const box2 = new T.Box3().setFromObject(clone);
        const ctr2 = new T.Vector3();
        box2.getCenter(ctr2);
        const gripFrac = (heldSpec && Number.isFinite(heldSpec.gripFrac)) ? heldSpec.gripFrac : 0.18;
        if (mode === 'grip') {
            clone.position.set(-ctr2.x, -box2.min.y - (box2.max.y - box2.min.y) * gripFrac, -ctr2.z);
        } else if (mode === 'shield') {
            clone.position.set(-ctr2.x, -ctr2.y, -ctr2.z);
        } else {
            clone.position.set(-ctr2.x, -box2.min.y, -ctr2.z);
        }
        return wrap;
    }

    function buildWhipProp(T) {
        const g = new T.Group();
        const leatherMat = new T.MeshStandardMaterial({ color: mkColor(T, '#4a2614', 0x4a2614) || 0x4a2614, roughness: 0.68, metalness: 0.14 });
        const brassMat = new T.MeshStandardMaterial({ color: mkColor(T, '#c89b3c', 0xc89b3c) || 0xc89b3c, roughness: 0.28, metalness: 0.85 });
        const handleGeo = new T.CylinderGeometry(0.013, 0.017, 0.22, 10);
        const handleMesh = new T.Mesh(handleGeo, leatherMat);
        handleMesh.position.y = 0.06;
        const pomGeo = new T.SphereGeometry(0.020, 10, 8);
        const pomMesh = new T.Mesh(pomGeo, brassMat);
        pomMesh.position.y = -0.05;
        const bolGeo = new T.CylinderGeometry(0.018, 0.016, 0.035, 10);
        const bolMesh = new T.Mesh(bolGeo, brassMat);
        bolMesh.position.y = 0.17;
        const lashGeo = new T.CylinderGeometry(0.008, 0.002, 0.34, 8);
        const lashMesh = new T.Mesh(lashGeo, leatherMat);
        lashMesh.position.set(0.03, 0.02, 0.08);
        lashMesh.rotation.set(0.45, 0.0, -0.22);
        g.add(handleMesh, pomMesh, bolMesh, lashMesh);
        _heroDisposables.push(leatherMat, brassMat, handleGeo, pomGeo, bolGeo, lashGeo);
        if (typeof T.TorusGeometry === 'function') {
            for (let c = 0; c < 3; c++) {
                const cGeo = new T.TorusGeometry(0.065 + c * 0.011, 0.0055, 8, 22);
                const cMesh = new T.Mesh(cGeo, leatherMat);
                cMesh.position.set(0.01 * (c - 1), 0.10 - c * 0.012, 0.065);
                cMesh.rotation.set(0.18, Math.PI * 0.42 + c * 0.10, 0.12);
                g.add(cMesh);
                _heroDisposables.push(cGeo);
            }
        }
        return g;
    }

    function syncBoneTrackers() {
        if (!_heroPivot || _boneTrackers.length === 0) return;
        const T = getThree();
        if (!T || typeof T.Vector3 !== 'function') return;
        if (!_tmpBoneVec) _tmpBoneVec = new T.Vector3();
        _heroPivot.updateMatrixWorld(true);
        for (let i = 0; i < _boneTrackers.length; i++) {
            const tr = _boneTrackers[i];
            if (!tr.bone || !tr.prop || typeof tr.bone.getWorldPosition !== 'function') continue;
            tr.bone.getWorldPosition(_tmpBoneVec);
            if (typeof _heroPivot.worldToLocal === 'function') _heroPivot.worldToLocal(_tmpBoneVec);
            tr.prop.position.set(_tmpBoneVec.x + tr.offset[0], _tmpBoneVec.y + tr.offset[1], _tmpBoneVec.z + tr.offset[2]);
            if (tr.isLight && _torchLight) {
                _torchLight.position.set(_tmpBoneVec.x + tr.offset[0], _tmpBoneVec.y + tr.offset[1] + 0.35, _tmpBoneVec.z + tr.offset[2] + 0.15);
            }
        }
    }

    function sync(player, realm, d3d) {
        const T = getThree();
        if (!T || !d3d) return null;
        ensureStudioScene(T);
        const spec = resolveHeroSpec(player, realm);
        if (_torchLight) _torchLight.intensity = (spec.leftHand && spec.leftHand.isLight) ? 1.85 : 0.0;
        if (spec.sig === _currentSig && _currentHeroRoot) return spec;

        _currentSig = spec.sig;
        const seq = ++_loadSeq;
        const safeLoad = (u) => u ? loadGlbEntry(d3d, u).catch(() => null) : Promise.resolve(null);
        const propSpecs = [
            { kind: 'right', url: spec.rightHand && spec.rightHand.url },
            { kind: 'left', url: spec.leftHand && spec.leftHand.url },
            { kind: 'head', url: spec.head && spec.head.url },
            { kind: 'back', url: spec.back && spec.back.url }
        ];
        const propPromises = propSpecs.map((ps) => safeLoad(ps.url));

        safeLoad(spec.heroGlb).then((heroEntry) => {
            if (seq !== _loadSeq || !_heroPivot) return;
            if (!heroEntry || !heroEntry.scene) return;
            clearCurrentHero();

            const clonedHero = (typeof d3d.cloneModelHierarchy === 'function')
                ? d3d.cloneModelHierarchy(heroEntry.scene)
                : heroEntry.scene.clone(true);

            const holder = new T.Group();
            holder.add(clonedHero);
            holder.updateMatrixWorld(true);
            const box = new T.Box3().setFromObject(clonedHero);
            const size = new T.Vector3();
            const center = new T.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const ratio = spec.targetH / Math.max(0.2, size.y);
            clonedHero.scale.multiplyScalar(ratio);
            holder.updateMatrixWorld(true);
            const box2 = new T.Box3().setFromObject(clonedHero);
            const ctr2 = new T.Vector3();
            box2.getCenter(ctr2);
            clonedHero.position.set(-ctr2.x, -box2.min.y, -ctr2.z);

            applyArmorMaterialAccent(clonedHero, spec.armorTier, T);
            if (clonedHero && typeof clonedHero.traverse === 'function') {
                clonedHero.traverse((c) => { if (c.isMesh) c.frustumCulled = false; });
            }
            _heroPivot.add(holder);
            _currentHeroRoot = holder;

            if (heroEntry.animations && heroEntry.animations.length > 0 && typeof T.AnimationMixer === 'function') {
                _mixer = new T.AnimationMixer(clonedHero);
                const idleClip = heroEntry.animations.find((a) => /^idle/i.test(a.name)) || heroEntry.animations[0];
                if (idleClip) _mixer.clipAction(idleClip).play();
            }

            const bones = findBoneMap(clonedHero);
            const rBone = pickBone(bones, ['mixamorigrighthand', 'righthand', 'handr']);
            const lBone = pickBone(bones, ['mixamoriglefthand', 'lefthand', 'handl']);
            const headBone = pickBone(bones, ['mixamorighead', 'head']);
            const spineBone = pickBone(bones, ['mixamorigspine2', 'spine2', 'spine1', 'spine']);

            const attachProp = (entry, targetSpan, mode, bone, fallbackPos, rot, heldSpec, boneOffset, isLightProp) => {
                if ((!entry || !entry.scene) && !(heldSpec && heldSpec.isWhipProp)) return;
                if (seq !== _loadSeq) return;
                const prop = (heldSpec && heldSpec.isWhipProp)
                    ? buildWhipProp(T)
                    : buildNormalizedProp(T, entry.scene, targetSpan, mode, heldSpec);
                if (rot) prop.rotation.set(rot[0], rot[1], rot[2]);
                if (isLightProp && typeof T.SphereGeometry === 'function') {
                    const flGeo = new T.SphereGeometry(0.036, 10, 8);
                    const flMat = new T.MeshStandardMaterial({
                        color: mkColor(T, '#ffbb44', 0xffbb44) || 0xffbb44,
                        emissive: mkColor(T, '#ff6a00', 0xff6a00) || 0xff6a00,
                        emissiveIntensity: 2.2,
                        roughness: 0.3
                    });
                    const flMesh = new T.Mesh(flGeo, flMat);
                    flMesh.position.set(0, 0.36, 0);
                    prop.add(flMesh);
                    _heroDisposables.push(flGeo, flMat);
                }
                if (bone && _heroPivot && typeof bone.getWorldPosition === 'function') {
                    const off = boneOffset || [0, 0, 0];
                    _heroPivot.add(prop);
                    _boneTrackers.push({ prop, bone, offset: off, isLight: Boolean(isLightProp) });
                    syncBoneTrackers();
                } else {
                    prop.position.set(fallbackPos[0], fallbackPos[1], fallbackPos[2]);
                    holder.add(prop);
                }
                _attachNodes.push(prop);
                if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(1200);
            };

            if (spec.rightHand && spec.rightHand.url) {
                if (spec.rightHand.subType === 'whip') {
                    attachProp(null, SLOT_DEFAULTS.melee, 'grip', rBone,
                        [-0.36, spec.targetH * 0.50, 0.24],
                        [0.42, 0.15, -0.22],
                        { isWhipProp: true },
                        [-0.04, 0.0, 0.05], false);
                } else {
                    propPromises[0].then((e) => {
                        const isBow = spec.rightHand.isBow;
                        const bowHasLeft = Boolean(isBow && spec.leftHand && spec.leftHand.url);
                        attachProp(e, isBow ? SLOT_DEFAULTS.bow : SLOT_DEFAULTS.melee, 'grip',
                            isBow ? (bowHasLeft ? rBone : (lBone || rBone)) : rBone,
                            isBow ? [bowHasLeft ? -0.36 : 0.36, spec.targetH * 0.52, 0.24] : [-0.36, spec.targetH * 0.50, 0.24],
                            isBow ? [0.15, Math.PI * 0.45, 0.15] : [1.38, 0.16, -0.18],
                            spec.rightHand.heldSpec || null,
                            isBow ? (bowHasLeft ? [-0.04, 0.02, 0.05] : [0.04, 0.02, 0.05]) : [-0.02, -0.02, 0.08], false);
                    });
                }
            }
            if (spec.leftHand && spec.leftHand.url) {
                propPromises[1].then((e) => {
                    const isL = spec.leftHand.isLight;
                    attachProp(e, isL ? SLOT_DEFAULTS.light : SLOT_DEFAULTS.shield, isL ? 'grip' : 'shield',
                        lBone,
                        [0.36, spec.targetH * 0.52, 0.24],
                        isL ? [0.46, -0.15, 0.18] : [0.0, -Math.PI * 0.42, 0.0],
                        spec.leftHand.heldSpec || null,
                        isL ? [0.02, 0.06, 0.14] : [0.08, 0.04, 0.06], isL);
                });
            }
            if (spec.head && spec.head.url) {
                propPromises[2].then((e) => {
                    if (!e || !e.scene || seq !== _loadSeq) return;
                    const prop = buildNormalizedProp(T, e.scene, spec.head.isCrown ? SLOT_DEFAULTS.crown : SLOT_DEFAULTS.head, 'center');
                    if (headBone) {
                        holder.updateMatrixWorld(true);
                        const bScale = new T.Vector3();
                        headBone.getWorldScale(bScale);
                        prop.scale.setScalar(1.0 / Math.max(0.0005, bScale.y || 1.0));
                        headBone.add(prop);
                    } else {
                        prop.position.set(0, spec.targetH - 0.12, 0);
                        holder.add(prop);
                    }
                    _attachNodes.push(prop);
                });
            }
            if (spec.back && spec.back.url) {
                propPromises[3].then((e) => {
                    if (!e || !e.scene || seq !== _loadSeq) return;
                    const prop = buildNormalizedProp(T, e.scene, spec.back.isPack ? SLOT_DEFAULTS.backpack : SLOT_DEFAULTS.cloak, 'center');
                    prop.rotation.set(0, Math.PI, 0);
                    if (spineBone) {
                        holder.updateMatrixWorld(true);
                        const bScale = new T.Vector3();
                        spineBone.getWorldScale(bScale);
                        prop.scale.setScalar(1.0 / Math.max(0.0005, bScale.y || 1.0));
                        spineBone.add(prop);
                    } else {
                        prop.position.set(0, spec.targetH * 0.56, -0.24);
                        holder.add(prop);
                    }
                    _attachNodes.push(prop);
                });
            }
            if (spec.ringCount > 0 || spec.hasAmulet) {
                const badgeCount = Math.min(3, (spec.hasAmulet ? 1 : 0) + Math.min(2, spec.ringCount));
                for (let bi = 0; bi < badgeCount; bi++) {
                    const sealGeo = new T.CylinderGeometry(0.048, 0.054, 0.022, 14);
                    const isAm = spec.hasAmulet && bi === 0;
                    const sealMat = new T.MeshStandardMaterial({
                        color: isAm ? 0xf5c542 : 0x58b8ff,
                        emissive: isAm ? 0x92400e : 0x1e40af,
                        emissiveIntensity: 0.75,
                        roughness: 0.25,
                        metalness: 0.86
                    });
                    const seal = new T.Mesh(sealGeo, sealMat);
                    const ang = (bi - (badgeCount - 1) * 0.5) * 0.42;
                    seal.position.set(Math.sin(ang) * 0.42, 0.124, Math.cos(ang) * 0.42);
                    _pedestalGroup.add(seal);
                    _attachNodes.push(seal);
                    _heroDisposables.push(sealGeo, sealMat);
                }
            }

            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(1500);
        }).catch(() => {});

        return spec;
    }

    let _stageAbort = null;
    function bindStageInteractions(stageEl) {
        if (!stageEl || _boundStageEl === stageEl) return;
        if (_stageAbort) { try { _stageAbort.abort(); } catch (_) {} _stageAbort = null; }
        _boundStageEl = stageEl;
        _stageAbort = typeof AbortController === 'function' ? new AbortController() : null;
        const opt = _stageAbort ? { signal: _stageAbort.signal } : undefined;
        const pOpt = _stageAbort ? { passive: false, signal: _stageAbort.signal } : { passive: false };
        stageEl.addEventListener('pointerdown', (e) => {
            _dragging = true;
            _dragX = e.clientX || 0;
            if (typeof stageEl.setPointerCapture === 'function') { try { stageEl.setPointerCapture(e.pointerId); } catch (_) {} }
        }, opt);
        stageEl.addEventListener('pointermove', (e) => {
            if (!_dragging) return;
            const nx = e.clientX || 0;
            _yaw += (nx - _dragX) * 0.012;
            _dragX = nx;
        }, opt);
        const endDrag = () => { _dragging = false; };
        stageEl.addEventListener('pointerup', endDrag, opt);
        stageEl.addEventListener('pointercancel', endDrag, opt);
        stageEl.addEventListener('wheel', (e) => {
            e.preventDefault();
            _zoom = Math.max(0.62, Math.min(1.45, _zoom + (e.deltaY > 0 ? 0.08 : -0.08)));
        }, pOpt);
    }

    function setActive(active, stageEl) {
        _active = Boolean(active);
        _stageEl = _active ? (stageEl || (typeof document !== 'undefined' && document.getElementById('sanctum-paperdoll-stage'))) : null;
        if (_active && _stageEl) bindStageInteractions(_stageEl);
    }

    function isActive() { return Boolean(_active && _stageEl); }
    function isHeroLoaded() { return Boolean(_currentHeroRoot); }
    function resetCamera() { _yaw = 0.28; _zoom = 1.0; _camPreset = 'full'; }
    function setCameraPreset(preset) {
        const key = String(preset || 'full').toLowerCase();
        if (key === 'reset') { resetCamera(); return _camPreset; }
        const cfg = CAMERA_PRESETS[key];
        if (cfg) {
            _camPreset = key;
            _zoom = cfg.zoom;
        } else {
            _camPreset = 'full';
            _zoom = CAMERA_PRESETS.full.zoom;
        }
        return _camPreset;
    }
    function getCameraPreset() { return _camPreset; }
    function adjustZoom(deltaZ) { _zoom = Math.max(0.54, Math.min(1.45, _zoom + (Number(deltaZ) || 0))); }
    function pulseEquipEffect() { _pulseTimer = 0.65; }

    function renderScissorPass(d3d, delta) {
        if (!_active || !_stageEl || !d3d || !d3d.renderer) return false;
        const r = d3d.renderer;
        const T = getThree();
        if (!T || !ensureStudioScene(T)) return false;
        // Keep studio isolated from outdoor daylight skybox IBL so obsidian backdrop stays crisp
        if (_studioScene.environment) _studioScene.environment = null;

        const rect = typeof _stageEl.getBoundingClientRect === 'function' ? _stageEl.getBoundingClientRect() : null;
        const canvas = r.domElement || d3d.canvas;
        const cRect = canvas && typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
        if (!rect || !cRect || rect.width < 32 || rect.height < 32 || cRect.width < 32 || cRect.height < 32) return false;

        const dt = Math.min(0.05, Math.max(0.0, Number(delta) || 0.016));
        if (_mixer) _mixer.update(dt);
        if (!_dragging && !isReducedMotion()) _yaw += dt * 0.20;
        if (_heroPivot) _heroPivot.rotation.y = _yaw;
        syncBoneTrackers();
        if (_pedestalGroup) _pedestalGroup.rotation.y = _yaw * 0.35;

        if (_pulseTimer > 0) {
            _pulseTimer = Math.max(0, _pulseTimer - dt);
            if (_rimLight) _rimLight.intensity = 1.35 + _pulseTimer * 2.4;
        } else if (_rimLight) {
            _rimLight.intensity = 1.35;
        }

        const canvasW = Math.round(cRect.width);
        const canvasH = Math.round(cRect.height);
        const sx = Math.round(rect.left - cRect.left);
        const sw = Math.round(rect.width);
        const sh = Math.round(rect.height);
        const sy = Math.round(cRect.height - (rect.top - cRect.top) - rect.height);
        const x0 = Math.max(0, Math.min(canvasW, sx));
        const x1 = Math.max(x0, Math.min(canvasW, sx + sw));
        const y0 = Math.max(0, Math.min(canvasH, sy));
        const y1 = Math.max(y0, Math.min(canvasH, sy + sh));
        const vx = x0;
        const vy = y0;
        const vw = x1 - x0;
        const vh = y1 - y0;
        if (vw <= 0 || vh <= 0 || vw < 16 || vh < 16) return false;

        const aspect = vw / vh;
        _studioCamera.aspect = aspect;
        const presetCfg = CAMERA_PRESETS[_camPreset] || CAMERA_PRESETS.full;
        const fitZ = aspect < 0.62 ? (2.10 / Math.max(0.36, aspect)) : 3.55;
        const targetCamY = _camPreset === 'full' ? (1.06 + (1.0 - _zoom) * 0.40) : presetCfg.camY;
        const targetCamZ = fitZ * _zoom;
        const targetLookY = _camPreset === 'full' ? 0.94 : presetCfg.lookY;
        if (!_camInit || isReducedMotion()) {
            _camCurY = targetCamY;
            _camCurZ = targetCamZ;
            _lookCurY = targetLookY;
            _camInit = true;
        } else {
            const lerpAlpha = Math.min(1.0, 1.0 - Math.exp(-10.0 * dt));
            _camCurY += (targetCamY - _camCurY) * lerpAlpha;
            _camCurZ += (targetCamZ - _camCurZ) * lerpAlpha;
            _lookCurY += (targetLookY - _lookCurY) * lerpAlpha;
        }
        _studioCamera.position.set(0, _camCurY, _camCurZ);
        _studioCamera.lookAt(0, _lookCurY, 0);
        _studioCamera.updateProjectionMatrix();

        if (!_scratchScissor && typeof T.Vector4 === 'function') _scratchScissor = new T.Vector4();
        if (!_scratchViewport && typeof T.Vector4 === 'function') _scratchViewport = new T.Vector4();
        if (!_scratchClearColor && typeof T.Color === 'function') _scratchClearColor = new T.Color();
        const prevAutoClear = r.autoClear;
        const prevScissorTest = typeof r.getScissorTest === 'function' ? r.getScissorTest() : false;
        const prevScissor = (typeof r.getScissor === 'function' && _scratchScissor) ? r.getScissor(_scratchScissor) : null;
        const prevViewport = (typeof r.getViewport === 'function' && _scratchViewport) ? r.getViewport(_scratchViewport) : null;
        const prevClearCol = (typeof r.getClearColor === 'function' && _scratchClearColor) ? r.getClearColor(_scratchClearColor) : null;
        const prevClearAlpha = typeof r.getClearAlpha === 'function' ? r.getClearAlpha() : 1.0;

        try {
            if (typeof r.setScissorTest === 'function') r.setScissorTest(true);
            if (typeof r.setScissor === 'function') r.setScissor(vx, vy, vw, vh);
            if (typeof r.setViewport === 'function') r.setViewport(vx, vy, vw, vh);
            if (typeof r.setClearColor === 'function') r.setClearColor(_studioClearColor || 0x0c1017, 1);
            r.autoClear = false;
            if (typeof r.clear === 'function') r.clear(true, true, false);
            r.render(_studioScene, _studioCamera);
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(120);
            return true;
        } finally {
            r.autoClear = prevAutoClear;
            if (typeof r.setScissorTest === 'function') r.setScissorTest(Boolean(prevScissorTest));
            if (prevScissor && typeof r.setScissor === 'function') r.setScissor(prevScissor);
            if (prevViewport && typeof r.setViewport === 'function') r.setViewport(prevViewport);
            if (prevClearCol && typeof r.setClearColor === 'function') r.setClearColor(prevClearCol, prevClearAlpha);
        }
    }

    function dispose() {
        clearCurrentHero();
        while (_ownedDisposables.length > 0) {
            const d = _ownedDisposables.pop();
            if (d && typeof d.dispose === 'function') { try { d.dispose(); } catch (_) {} }
        }
        _studioScene = null;
        _studioCamera = null;
        _heroPivot = null;
        _pedestalGroup = null;
        _active = false;
        _stageEl = null;
        if (_stageAbort) { try { _stageAbort.abort(); } catch (_) {} _stageAbort = null; }
        _boundStageEl = null;
        _currentSig = '';
    }

    return Object.freeze({
        HERO_MODEL_PATHS,
        resolveHeroArchetype,
        resolveHeroSpec,
        sync,
        setActive,
        isActive,
        isHeroLoaded,
        resetCamera,
        setCameraPreset,
        getCameraPreset,
        adjustZoom,
        pulseEquipEffect,
        renderScissorPass,
        dispose
    });
});
