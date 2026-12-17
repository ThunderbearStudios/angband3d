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
        light: 0.34,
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
        if (isFemale && /\b(mage|wizard|sorcer|witch|enchant|priest|cleric|druid|necromanc|mystic|shaman|healer|tourist)\b/.test(cls)) return 'sorceress';
        if (/\b(sorceress|witch|enchantress|priestess)\b/.test(cls)) return 'sorceress';
        if (isFemale || /\b(valkyrie)\b/.test(cls)) {
            return /\b(rogue|thief|assassin)\b/.test(cls) ? 'rogue' : 'valkyrie';
        }
        if (/\b(mage|wizard|sorcer|priest|cleric|druid|necromanc|mystic|shaman|healer|high-mage|chaos-warrior)\b/.test(cls)) return 'priest';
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
        return (k && reg.POLYHAVEN_ITEM_GLTF_PATHS[k]) ? { url: reg.POLYHAVEN_ITEM_GLTF_PATHS[k], key: k, subType: res.subType, category: res.category } : null;
    }

    function fallbackEquipCategory(it, nm) {
        const g = String((it && it.glyph) || '');
        const s = String(nm || '').toLowerCase();
        if (g === '}' || /\b(bow|sling|crossbow|xbow)\b/.test(s)) return 'bow';
        if (g === '|' || g === '\\' || /\b(sword|blade|dagger|axe|mace|hammer|spear|glaive|halberd)\b/.test(s)) return 'melee';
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
    let _yaw = 0.28;
    let _zoom = 1.0;
    let _dragging = false;
    let _dragX = 0;
    let _pulseTimer = 0;
    let _rimLight = null;
    let _torchLight = null;
    let _currentSig = '';
    let _loadSeq = 0;
    let _currentHeroRoot = null;
    const _attachNodes = [];
    const _ownedDisposables = [];
    const _glbSceneCache = new Map();
    const _glbPromiseCache = new Map();
    let _boundStageEl = null;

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
        const p = new Promise((resolve) => {
            loader.load(resolveAssetUrl(url), (gltf) => {
                const sc = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
                if (!sc) { resolve(null); return; }
                const entry = { scene: sc, animations: Array.isArray(gltf.animations) ? gltf.animations : [] };
                _glbSceneCache.set(url, entry);
                resolve(entry);
            }, undefined, () => resolve(null));
        });
        _glbPromiseCache.set(url, p);
        return p;
    }

    function ensureStudioScene(T) {
        if (_studioScene && _studioCamera && _heroPivot) return true;
        if (!T) return false;
        _studioScene = new T.Scene();
        _studioScene.background = null;

        _studioCamera = new T.PerspectiveCamera(34, 1.0, 0.1, 25);
        _studioCamera.position.set(0, 1.18, 3.05);
        _studioCamera.lookAt(0, 0.92, 0);

        const hemi = new T.HemisphereLight(0xa4c0e8, 0x242b38, 1.15);
        const key = new T.DirectionalLight(0xffe5b8, 2.75);
        key.position.set(2.2, 3.6, 2.8);
        const rim = new T.DirectionalLight(0x78b0ff, 1.65);
        rim.position.set(-2.4, 2.2, -2.5);
        _rimLight = rim;

        const torch = new T.PointLight(0xffaa44, 0.0, 4.5, 1.6);
        torch.position.set(-0.55, 1.05, 0.45);
        _torchLight = torch;

        _studioScene.add(hemi, key, rim, torch);

        _pedestalGroup = new T.Group();
        const baseGeo = new T.CylinderGeometry(0.68, 0.76, 0.12, 32);
        const baseMat = new T.MeshStandardMaterial({ color: 0x1d222c, roughness: 0.72, metalness: 0.25 });
        const baseMesh = new T.Mesh(baseGeo, baseMat);
        baseMesh.position.y = 0.06;

        const ringGeo = new T.TorusGeometry(0.69, 0.022, 10, 48);
        const ringMat = new T.MeshStandardMaterial({ color: 0xc8a253, roughness: 0.34, metalness: 0.84, emissive: 0x3b2a08, emissiveIntensity: 0.28 });
        const ringMesh = new T.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI * 0.5;
        ringMesh.position.y = 0.12;

        _pedestalGroup.add(baseMesh, ringMesh);
        _ownedDisposables.push(baseGeo, baseMat, ringGeo, ringMat);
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
        while (_attachNodes.length > 0) {
            const node = _attachNodes.pop();
            if (node && node.parent) node.parent.remove(node);
        }
        if (_heroPivot && _currentHeroRoot) {
            _heroPivot.remove(_currentHeroRoot);
        }
        _currentHeroRoot = null;
    }

    function applyArmorMaterialAccent(heroRoot, armorTier) {
        if (!heroRoot || !heroRoot.traverse || !armorTier || armorTier === 'none') return;
        const metalMap = { dragon: 0.65, mithril: 0.82, plate: 0.78, chain: 0.58, leather: 0.18, robe: 0.06 };
        const roughMap = { dragon: 0.36, mithril: 0.28, plate: 0.32, chain: 0.44, leather: 0.74, robe: 0.86 };
        const mVal = metalMap[armorTier] ?? 0.4;
        const rVal = roughMap[armorTier] ?? 0.55;
        heroRoot.traverse((c) => {
            if (!c.isMesh || !c.material) return;
            const cloneMat = c.material.clone ? c.material.clone() : c.material;
            cloneMat.metalness = Math.max(Number(cloneMat.metalness) || 0, mVal * 0.65);
            cloneMat.roughness = Math.min(Number(cloneMat.roughness) || 0.7, rVal);
            c.material = cloneMat;
            _ownedDisposables.push(cloneMat);
        });
    }

    function buildNormalizedProp(T, scene, targetSpan, mode) {
        const wrap = new T.Group();
        const clone = scene.clone(true);
        wrap.add(clone);
        wrap.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(clone);
        const sz = new T.Vector3();
        const ctr = new T.Vector3();
        box.getSize(sz);
        box.getCenter(ctr);
        const dim = mode === 'width' ? Math.max(0.01, sz.x, sz.z) : Math.max(0.01, sz.y, sz.x * 0.5);
        const s = targetSpan / dim;
        clone.scale.multiplyScalar(s);
        wrap.updateMatrixWorld(true);
        const box2 = new T.Box3().setFromObject(clone);
        const ctr2 = new T.Vector3();
        box2.getCenter(ctr2);
        if (mode === 'grip') {
            clone.position.set(-ctr2.x, -box2.min.y - (box2.max.y - box2.min.y) * 0.18, -ctr2.z);
        } else {
            clone.position.set(-ctr2.x, -ctr2.min.y, -ctr2.z);
        }
        return wrap;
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
        const urls = [spec.heroGlb];
        if (spec.rightHand && spec.rightHand.url) urls.push(spec.rightHand.url);
        if (spec.leftHand && spec.leftHand.url) urls.push(spec.leftHand.url);
        if (spec.head && spec.head.url) urls.push(spec.head.url);
        if (spec.back && spec.back.url) urls.push(spec.back.url);

        Promise.all(urls.map((u) => loadGlbEntry(d3d, u))).then((entries) => {
            if (seq !== _loadSeq || !_heroPivot) return;
            const heroEntry = entries[0];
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

            applyArmorMaterialAccent(clonedHero, spec.armorTier);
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

            let idx = 1;
            const attachProp = (entry, targetSpan, mode, bone, fallbackPos, rot) => {
                if (!entry || !entry.scene) return;
                const prop = buildNormalizedProp(T, entry.scene, targetSpan, mode);
                if (bone) {
                    holder.updateMatrixWorld(true);
                    const bScale = new T.Vector3();
                    bone.getWorldScale(bScale);
                    const invS = 1.0 / Math.max(0.0005, bScale.y || 1.0);
                    prop.scale.setScalar(invS);
                    if (rot) prop.rotation.set(rot[0], rot[1], rot[2]);
                    bone.add(prop);
                } else {
                    prop.position.set(fallbackPos[0], fallbackPos[1], fallbackPos[2]);
                    if (rot) prop.rotation.set(rot[0], rot[1], rot[2]);
                    holder.add(prop);
                }
                _attachNodes.push(prop);
            };

            if (spec.rightHand && spec.rightHand.url) {
                const isBow = spec.rightHand.isBow;
                attachProp(entries[idx++], isBow ? SLOT_DEFAULTS.bow : SLOT_DEFAULTS.melee, 'grip',
                    isBow ? (lBone || rBone) : rBone,
                    [0.36, spec.targetH * 0.50, 0.22],
                    isBow ? [0, Math.PI * 0.5, 0.15] : [-Math.PI * 0.25, 0, -0.18]);
            }
            if (spec.leftHand && spec.leftHand.url) {
                const isL = spec.leftHand.isLight;
                attachProp(entries[idx++], isL ? SLOT_DEFAULTS.light : SLOT_DEFAULTS.shield, 'center',
                    lBone,
                    [-0.36, spec.targetH * 0.52, 0.20],
                    isL ? [0, 0, 0] : [0, Math.PI * 0.5, 0]);
            }
            if (spec.head && spec.head.url) {
                attachProp(entries[idx++], spec.head.isCrown ? SLOT_DEFAULTS.crown : SLOT_DEFAULTS.head, 'center',
                    headBone,
                    [0, spec.targetH * 0.90, 0],
                    [0, 0, 0]);
                if (!headBone && _attachNodes.length > 0) {
                    const last = _attachNodes[_attachNodes.length - 1];
                    last.position.y = spec.targetH - 0.12;
                }
            }
            if (spec.back && spec.back.url) {
                attachProp(entries[idx++], spec.back.isPack ? SLOT_DEFAULTS.backpack : SLOT_DEFAULTS.cloak, 'center',
                    spineBone,
                    [0, spec.targetH * 0.56, -0.24],
                    [0, Math.PI, 0]);
            }
            if (spec.ringCount > 0 || spec.hasAmulet) {
                const badgeCount = Math.min(3, (spec.hasAmulet ? 1 : 0) + Math.min(2, spec.ringCount));
                for (let bi = 0; bi < badgeCount; bi++) {
                    const orbGeo = new T.OctahedronGeometry(0.055, 0);
                    const isAm = spec.hasAmulet && bi === 0;
                    const orbMat = new T.MeshStandardMaterial({
                        color: isAm ? 0xf5c542 : 0x58b8ff,
                        emissive: isAm ? 0xb45309 : 0x1d4ed8,
                        emissiveIntensity: 0.9,
                        roughness: 0.2,
                        metalness: 0.85
                    });
                    const orb = new T.Mesh(orbGeo, orbMat);
                    const ang = (bi - (badgeCount - 1) * 0.5) * 0.8;
                    orb.position.set(Math.sin(ang) * 0.52, 0.24 + bi * 0.10, Math.cos(ang) * 0.42);
                    _pedestalGroup.add(orb);
                    _attachNodes.push(orb);
                    _ownedDisposables.push(orbGeo, orbMat);
                }
            }

            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(240);
        }).catch(() => {});

        return spec;
    }

    function bindStageInteractions(stageEl) {
        if (!stageEl || _boundStageEl === stageEl) return;
        _boundStageEl = stageEl;
        stageEl.addEventListener('pointerdown', (e) => {
            _dragging = true;
            _dragX = e.clientX || 0;
            if (typeof stageEl.setPointerCapture === 'function') { try { stageEl.setPointerCapture(e.pointerId); } catch (_) {} }
        });
        stageEl.addEventListener('pointermove', (e) => {
            if (!_dragging) return;
            const nx = e.clientX || 0;
            _yaw += (nx - _dragX) * 0.012;
            _dragX = nx;
        });
        const endDrag = () => { _dragging = false; };
        stageEl.addEventListener('pointerup', endDrag);
        stageEl.addEventListener('pointercancel', endDrag);
        stageEl.addEventListener('wheel', (e) => {
            e.preventDefault();
            _zoom = Math.max(0.62, Math.min(1.45, _zoom + (e.deltaY > 0 ? 0.08 : -0.08)));
        }, { passive: false });
    }

    function setActive(active, stageEl) {
        _active = Boolean(active);
        _stageEl = _active ? (stageEl || (typeof document !== 'undefined' && document.getElementById('sanctum-paperdoll-stage'))) : null;
        if (_active && _stageEl) bindStageInteractions(_stageEl);
    }

    function isActive() { return Boolean(_active && _stageEl); }
    function resetCamera() { _yaw = 0.28; _zoom = 1.0; }
    function adjustZoom(deltaZ) { _zoom = Math.max(0.62, Math.min(1.45, _zoom + (Number(deltaZ) || 0))); }
    function pulseEquipEffect() { _pulseTimer = 0.65; }

    function renderScissorPass(d3d, delta) {
        if (!_active || !_stageEl || !d3d || !d3d.renderer) return false;
        const r = d3d.renderer;
        const T = getThree();
        if (!T || !ensureStudioScene(T)) return false;
        if (d3d.scene && d3d.scene.environment && _studioScene.environment !== d3d.scene.environment) {
            _studioScene.environment = d3d.scene.environment;
        }

        const rect = typeof _stageEl.getBoundingClientRect === 'function' ? _stageEl.getBoundingClientRect() : null;
        const canvas = r.domElement || d3d.canvas;
        const cRect = canvas && typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
        if (!rect || !cRect || rect.width < 32 || rect.height < 32 || cRect.width < 32 || cRect.height < 32) return false;

        const dt = Math.min(0.05, Math.max(0.0, Number(delta) || 0.016));
        if (_mixer) _mixer.update(dt);

        const reduced = typeof root !== 'undefined' && root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!_dragging && !reduced) _yaw += dt * 0.20;
        if (_heroPivot) _heroPivot.rotation.y = _yaw;
        if (_pedestalGroup) _pedestalGroup.rotation.y = _yaw * 0.35;

        if (_pulseTimer > 0) {
            _pulseTimer = Math.max(0, _pulseTimer - dt);
            if (_rimLight) _rimLight.intensity = 1.35 + _pulseTimer * 2.4;
        } else if (_rimLight) {
            _rimLight.intensity = 1.35;
        }

        const vx = Math.max(0, Math.round(rect.left - cRect.left));
        const vw = Math.min(Math.round(cRect.width - vx), Math.round(rect.width));
        const vh = Math.round(rect.height);
        const vyTop = rect.top - cRect.top;
        const vy = Math.max(0, Math.round(cRect.height - vyTop - vh));
        if (vw < 16 || vh < 16) return false;

        _studioCamera.aspect = vw / vh;
        _studioCamera.position.set(0, 1.06 + (1.0 - _zoom) * 0.42, 3.15 * _zoom);
        _studioCamera.lookAt(0, _zoom < 0.85 ? 1.24 : 0.94, 0);
        _studioCamera.updateProjectionMatrix();

        const prevAutoClear = r.autoClear;
        const prevScissorTest = typeof r.getScissorTest === 'function' ? r.getScissorTest() : false;
        const prevScissor = (typeof r.getScissor === 'function' && typeof T.Vector4 === 'function') ? r.getScissor(new T.Vector4()) : null;
        const prevViewport = (typeof r.getViewport === 'function' && typeof T.Vector4 === 'function') ? r.getViewport(new T.Vector4()) : null;
        const prevClearCol = (typeof r.getClearColor === 'function' && typeof T.Color === 'function') ? r.getClearColor(new T.Color()) : null;
        const prevClearAlpha = typeof r.getClearAlpha === 'function' ? r.getClearAlpha() : 1.0;

        try {
            if (typeof r.setScissorTest === 'function') r.setScissorTest(true);
            if (typeof r.setScissor === 'function') r.setScissor(vx, vy, vw, vh);
            if (typeof r.setViewport === 'function') r.setViewport(vx, vy, vw, vh);
            if (typeof r.setClearColor === 'function') r.setClearColor(0x141820, 1);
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
        resetCamera,
        adjustZoom,
        pulseEquipEffect,
        renderScissorPass,
        dispose
    });
});
