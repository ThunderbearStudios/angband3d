#!/usr/bin/env node
/**
 * test_v14_4_sanctum_ui.js — Fast Gate Contract & Behavioral Tests for Stage B Sanctum UI
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'server', 'public', 'js');
const CSS_DIR = path.join(ROOT, 'server', 'public', 'css');

let passed = 0;
function check(name, fn) {
    fn();
    passed++;
}

// 1. Static hygiene: Zero innerHTML, zero emoji (UI-DARK-01), merchant-overlay mode fix
check('Sanctum files have zero innerHTML and zero emoji', () => {
    const files = [
        path.join(JS_DIR, 'sanctum-paperdoll.js'),
        path.join(JS_DIR, 'sanctum-ui.js'),
        path.join(JS_DIR, 'sanctum-merchant.js'),
        path.join(JS_DIR, 'merchant-overlay.js'),
        path.join(CSS_DIR, 'sanctum-ui.css')
    ];
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u2328]/u;
    for (const f of files) {
        const txt = fs.readFileSync(f, 'utf8');
        assert.ok(!/\.innerHTML\s*=|\.outerHTML\s*=|\.insertAdjacentHTML\s*\(/.test(txt), `Forbidden HTML sink in ${path.basename(f)}`);
        assert.ok(!emojiRe.test(txt), `Emoji found in ${path.basename(f)} (violates UI-DARK-01)`);
    }
    const merchSrc = fs.readFileSync(path.join(JS_DIR, 'merchant-overlay.js'), 'utf8');
    assert.ok(merchSrc.includes("sc.classify(frame).mode === 'store'"), 'merchant-overlay.js must check sc.classify(frame).mode === "store"');
    assert.ok(merchSrc.includes('Classic CRT [Tab]'), 'merchant-overlay.js must expose Classic CRT [Tab]');
});

// 2. SanctumPaperdoll archetype + gear attachment + WebGL scissor finally guard
check('SanctumPaperdoll resolves 9-realm hero archetypes & restores WebGL state on throw', () => {
    const MasterRegistry = require(path.join(JS_DIR, 'master-item-registry.js'));
    global.MASTER_ITEM_REGISTRY = MasterRegistry;
    const SanctumPaperdoll = require(path.join(JS_DIR, 'sanctum-paperdoll.js'));

    assert.strictEqual(SanctumPaperdoll.resolveHeroArchetype({ race: 'Dwarf', class: 'Warrior' }, 'angband'), 'dwarf');
    assert.strictEqual(SanctumPaperdoll.resolveHeroArchetype({ race: 'Dark-Elf', class: 'Mage', gender: 'male' }, 'angband'), 'dark_elf');
    assert.strictEqual(SanctumPaperdoll.resolveHeroArchetype({ race: 'Human', class: 'Mage', gender: 'female' }, 'angband'), 'sorceress');
    assert.strictEqual(SanctumPaperdoll.resolveHeroArchetype({ race: 'Human', class: 'Valkyrie', gender: 'female' }, 'nethack'), 'valkyrie');
    assert.strictEqual(SanctumPaperdoll.resolveHeroArchetype({ race: 'Human', class: 'Samurai', gender: 'male' }, 'nethack'), 'samurai');

    const spec = SanctumPaperdoll.resolveHeroSpec({
        race: 'Human',
        class: 'Warrior',
        equip: [
            { name: 'Long Sword (+2,+3)', glyph: '|' },
            { name: 'Long Bow (x3)', glyph: '}' },
            { name: 'Brass Lantern', glyph: '~' },
            { name: 'Iron Helm [+5]', glyph: ']' },
            { name: 'Elven Cloak [+4]', glyph: '(' },
            { name: 'Mithril Chain Mail (-1) [28,+12]', glyph: '[' },
            { name: 'Ring of Speed (+5)', glyph: '=' },
            { name: 'Amulet of the Magi', glyph: '"' }
        ]
    }, 'angband');

    assert.strictEqual(spec.archetype, 'guard');
    assert.strictEqual(spec.armorTier, 'mithril');
    assert.ok(spec.rightHand && spec.rightHand.url, 'Expected right-hand weapon model');
    assert.ok(spec.leftHand && spec.leftHand.isLight, 'Expected lantern/light in left hand');
    assert.ok(spec.head && spec.head.url, 'Expected helm model on head');
    assert.ok(spec.back && spec.back.url, 'Expected cloak model on back');
    assert.strictEqual(spec.ringCount, 1);
    assert.strictEqual(spec.hasAmulet, true);

    // Mock Three.js + WebGLRenderer throwing during render() -> assert scissor/viewport restored
    const calls = [];
    class Vec4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } }
    class Color { constructor(v = 0) { this.v = v; } }
    class Obj3D {
        constructor() { this.children = []; this.position = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; } }; this.rotation = { x: 0, y: 0, z: 0 }; }
        add(...xs) { this.children.push(...xs); }
        remove(x) { this.children = this.children.filter((c) => c !== x); }
    }
    global.THREE = {
        Scene: class extends Obj3D {},
        Group: class extends Obj3D {},
        PerspectiveCamera: class extends Obj3D { lookAt() {} updateProjectionMatrix() {} },
        HemisphereLight: class extends Obj3D {},
        DirectionalLight: class extends Obj3D {},
        PointLight: class extends Obj3D {},
        CylinderGeometry: class { dispose() {} },
        TorusGeometry: class { dispose() {} },
        OctahedronGeometry: class { dispose() {} },
        MeshStandardMaterial: class { dispose() {} },
        Mesh: class extends Obj3D {},
        Vector4: Vec4,
        Color
    };
    const stageEl = {
        addEventListener() {},
        getBoundingClientRect: () => ({ left: 100, top: 80, width: 320, height: 420 })
    };
    const renderer = {
        autoClear: true,
        domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }) },
        getScissorTest: () => false,
        getScissor: () => new Vec4(0, 0, 1440, 900),
        getViewport: () => new Vec4(0, 0, 1440, 900),
        getClearColor: () => new Color(0x000000),
        getClearAlpha: () => 1.0,
        setScissorTest(v) { calls.push(['scissorTest', v]); },
        setScissor(x, y, w, h) { calls.push(['scissor', typeof x === 'object' ? x.z : w]); },
        setViewport(x, y, w, h) { calls.push(['viewport', typeof x === 'object' ? x.z : w]); },
        setClearColor() {},
        clear() {},
        render() { throw new Error('Simulated render boom'); }
    };
    SanctumPaperdoll.setActive(true, stageEl);
    assert.throws(() => SanctumPaperdoll.renderScissorPass({ renderer }, 0.016), /Simulated render boom/);
    const lastScissorTest = calls.filter((c) => c[0] === 'scissorTest').pop();
    const lastViewport = calls.filter((c) => c[0] === 'viewport').pop();
    assert.strictEqual(lastScissorTest[1], false, 'ScissorTest must be restored in finally');
    assert.strictEqual(lastViewport[1], 1440, 'Viewport must be restored in finally');
    SanctumPaperdoll.dispose();
    delete global.THREE;
});

// 3. Minimal DOM harness for SanctumUI + SanctumMerchant
function installMockDom() {
    class MockEl {
        constructor(tag) {
            this.tagName = String(tag).toUpperCase();
            this.children = [];
            this.parent = null;
            this.className = '';
            this.id = '';
            this.dataset = {};
            this.textContent = '';
            this.value = '';
            this.disabled = false;
            this.title = '';
            this._attrs = {};
            this._listeners = {};
        }
        get firstChild() { return this.children[0] || null; }
        get classList() {
            const self = this;
            return {
                add(...cs) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); cs.forEach((c) => s.add(c)); self.className = [...s].join(' '); },
                remove(...cs) { const r = new Set(cs); self.className = self.className.split(/\s+/).filter((c) => c && !r.has(c)).join(' '); },
                contains(c) { return self.className.split(/\s+/).includes(c); }
            };
        }
        appendChild(c) { c.parent = this; this.children.push(c); return c; }
        append(...cs) { cs.forEach((c) => this.appendChild(c)); }
        removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; return c; }
        remove() { if (this.parent) this.parent.removeChild(this); }
        setAttribute(k, v) { this._attrs[k] = String(v); }
        addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); }
        contains(node) {
            if (node === this) return true;
            return this.children.some((c) => c.contains && c.contains(node));
        }
        querySelector(sel) {
            const cls = sel.startsWith('.') ? sel.slice(1) : null;
            const id = sel.startsWith('#') ? sel.slice(1) : null;
            for (const c of this.children) {
                if ((cls && c.classList.contains(cls)) || (id && c.id === id)) return c;
                const deep = c.querySelector(sel);
                if (deep) return deep;
            }
            return null;
        }
        focus() {}
        blur() {}
    }
    const body = new MockEl('body');
    global.document = {
        body,
        activeElement: null,
        createElement: (tag) => new MockEl(tag),
        createElementNS: (_ns, tag) => new MockEl(tag),
        getElementById: (id) => body.querySelector('#' + id)
    };
}

check('SanctumUI covers 9-realm stats, 12 equip sockets, spells, commands, and Tab CRT toggle', () => {
    installMockDom();
    const sent = [];
    let forceTermCalls = 0;
    global.__app = {
        realm: 'angband',
        network: { sendKey: (k) => sent.push(k) },
        setForceTerminal: (v) => { if (v) forceTermCalls++; },
        lastSpells: [{ key: 'a', name: 'Magic Missile', level: 1, mana: 1, fail: 5, bookKey: 'a' }]
    };
    global.CommandPalette = require(path.join(JS_DIR, 'command-palette.js'));
    const SanctumUI = require(path.join(JS_DIR, 'sanctum-ui.js'));

    const realms = ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];
    for (const r of realms) {
        const st = SanctumUI.buildHeroStatsVm({
            realm: r,
            depth: r === 'silq' ? 2 : 0,
            player: { name: 'Hero', race: 'Elf', class: 'Ranger', lev: 5, hp: 40, maxHp: 45, sp: 12, maxSp: 15, ac: 18, str: 16, melee: 8, evasion: 11, au: 250 }
        }, r);
        assert.ok(st.cells.length >= 4, `Expected stats cells for realm ${r}`);
        if (r === 'silq') assert.ok(st.cells.some((c) => c.k === 'MEL'), 'Sil-Q must surface MEL');
        const sp = SanctumUI.buildSpellsVm({ realm: r }, r);
        assert.ok(sp.actions.length >= 3, `Expected spell actions for ${r}`);
    }

    const eqRes = SanctumUI.resolveEquipSlots({
        equip: [
            { name: 'Long Sword', where: 'wielding' },
            { name: 'Brass Lantern', where: 'light' },
            { name: 'Ring of Protection', where: 'left hand' },
            { name: 'Ring of Strength', where: 'right hand' }
        ]
    }, 'angband');
    assert.strictEqual(eqRes.sockets.length, 12);
    assert.strictEqual(eqRes.sockets.find((s) => s.id === 'melee').item.name, 'Long Sword');
    assert.strictEqual(eqRes.sockets.find((s) => s.id === 'ring2').item.name, 'Ring of Strength');

    SanctumUI.show({
        realm: 'angband',
        depth: 0,
        player: {
            name: 'Alden',
            race: 'Human',
            class: 'Mage',
            au: 320,
            inv: [{ key: 'a', name: 'Potion of Healing', glyph: '!' }, { key: 'b', name: "Ringil'", glyph: '|' }],
            equip: [{ name: 'Dagger', where: 'wielding' }]
        }
    }, 'angband');
    assert.strictEqual(SanctumUI.isOpen(), true);
    assert.strictEqual(SanctumUI.detectRarityClass({ name: "'Ringil'" }), 'rarity-artifact');
    assert.strictEqual(SanctumUI.resolveItemCategory({ name: 'Potion of Healing', glyph: '!' }), 'consumables');

    // Keyboard tab switching & CRT handoff
    SanctumUI.handleKeyDown({ key: '2', preventDefault() {} });
    SanctumUI.handleKeyDown({ key: '3', preventDefault() {} });
    SanctumUI.handleKeyDown({ key: 'Tab', preventDefault() {} });
    assert.strictEqual(SanctumUI.isOpen(), false, 'Tab must switch cleanly to Classic CRT');
    assert.strictEqual(forceTermCalls, 1);

    SanctumUI.show({ realm: 'angband', player: { name: 'Alden', hp: 20, maxHp: 20, inv: [], equip: [] } }, 'angband');
    assert.strictEqual(SanctumUI.refresh({ seq: 999, realm: 'angband', player: { name: 'Alden', hp: 20, maxHp: 20, inv: [], equip: [] } }, 'angband'), false, 'refresh must skip unchanged digest even if seq changes');
    assert.strictEqual(SanctumUI.refresh({ seq: 1000, realm: 'angband', player: { name: 'Alden', hp: 18, maxHp: 20, inv: [], equip: [] } }, 'angband'), true, 'refresh must re-render when HP/equip/inv digest changes');
    SanctumUI.handleKeyDown({ key: 'Escape', preventDefault() {} });
    assert.strictEqual(SanctumUI.isOpen(), false);
});

check('SanctumMerchant parses store/home terminal frames & routes actions', () => {
    installMockDom();
    const sent = [];
    let forceTermCalls = 0;
    global.__app = {
        network: { sendKey: (k) => sent.push(k) },
        setForceTerminal: (v) => { if (v) forceTermCalls++; }
    };
    const SanctumMerchant = require(path.join(JS_DIR, 'sanctum-merchant.js'));

    const parsed = SanctumMerchant.parseStoreFrame({
        player: { au: 180, inv: [{ key: 'a', name: 'Ration of Food' }] },
        termLines: [
            'General Store (Barnabas the Trader)',
            'Purse: 180 Au',
            'a) a Brass Lantern           1.5 lb   35',
            'b) a Long Sword (1d8)        9.0 lb   280',
            '',
            'Buy which item?'
        ]
    });
    assert.strictEqual(parsed.storeName, 'General Store');
    assert.strictEqual(parsed.keeperName, 'Barnabas the Trader');
    assert.strictEqual(parsed.gold, 180);
    assert.strictEqual(parsed.wares.length, 2);
    assert.strictEqual(parsed.wares[1].price, 280);
    assert.strictEqual(parsed.subPrompt, 'buy');

    const homeParsed = SanctumMerchant.parseStoreFrame({
        player: { au: 50 },
        termLines: ['Your Home', '', 'a) a Cloak of Protection', '']
    });
    assert.strictEqual(homeParsed.isHome, true);

    const canonicalRowsParsed = SanctumMerchant.parseStoreFrame({
        player: { gold: 420 },
        term: {
            rows: [
                { g: 'Armoury (Dwarven Smith)' },
                { g: 'Purse: 420 Au' },
                { g: 'a) a Chain Mail (-2) [14,+2]    12.0 lb   390' },
                { g: 'b) a Small Metal Shield [5,+0]   6.5 lb   140' },
                { g: 'Sell which item?' }
            ]
        }
    });
    assert.strictEqual(canonicalRowsParsed.storeName, 'Armoury');
    assert.strictEqual(canonicalRowsParsed.keeperName, 'Dwarven Smith');
    assert.strictEqual(canonicalRowsParsed.gold, 420);
    assert.strictEqual(canonicalRowsParsed.wares.length, 2);
    assert.strictEqual(canonicalRowsParsed.wares[0].price, 390);
    assert.strictEqual(canonicalRowsParsed.subPrompt, 'sell');

    SanctumMerchant.sync({
        player: { au: 180, inv: [{ key: 'a', name: 'Ration of Food' }] },
        termLines: ['General Store (Barnabas)', 'Purse: 180 Au', 'a) Brass Lantern 1.5 lb 35']
    });
    assert.strictEqual(SanctumMerchant.isOpen(), true);

    // Regression: store_examine overlay (ui.overlay=3) with stale ware rows m..r below '(Press any key to continue.)'
    const examineParsed = SanctumMerchant.parseStoreFrame({
        ui: { overlay: 3 },
        player: { au: 124 },
        termLines: [
            '40 Potions of Cure Light Wounds {unseen}',
            'Can be destroyed by cold, sound, shards, ice, force.',
            'It can be quaffed.',
            '',
            '',
            '',
            '',
            '',
            '(Press any key to continue.)',
            'm) 40 Scrolls of Remove Curse {unseen} 0.5 lb 100',
            'n) 2 Scrolls of Remove Hunger {unseen} 0.5 lb 10',
            'r) 30 Scrolls of Holy Chant {unseen} 0.5 lb 40'
        ]
    });
    assert.strictEqual(examineParsed.wares.length, 0, 'store_examine must ignore stale rows below Press any key');
    assert.strictEqual(examineParsed.subPrompt, 'more');
    assert.strictEqual(examineParsed.storeName, 'General Store', 'store_examine must preserve cached store name');
    assert.strictEqual(examineParsed.inspectLines[0], '40 Potions of Cure Light Wounds {unseen}');
    assert.strictEqual(examineParsed.inspectLines[1], 'Can be destroyed by cold, sound, shards, ice, force.');

    SanctumMerchant.handleKeyDown({ key: 'Escape', preventDefault() {} });
    assert.strictEqual(sent[0], 'escape');
    SanctumMerchant.handleKeyDown({ key: 'Tab', preventDefault() {} });
    assert.strictEqual(forceTermCalls, 1);
    assert.strictEqual(SanctumMerchant.isOpen(), false);
});

check('Dist bundles enforce boot + game <= 286,720 B and lazy sanctum assets exist', () => {
    const distDir = path.join(ROOT, 'server', 'public', 'dist');
    const bootBr = path.join(distDir, 'boot.min.js.br');
    const gameBr = path.join(distDir, 'game.min.js.br');
    const sanctumBr = path.join(distDir, 'sanctum-ui.min.js.br');
    const sanctumCssBr = path.join(distDir, 'sanctum-ui.min.css.br');
    assert.ok(fs.existsSync(bootBr) && fs.existsSync(gameBr), 'boot.min.js.br or game.min.js.br missing in server/public/dist');
    const total = fs.statSync(bootBr).size + fs.statSync(gameBr).size;
    assert.ok(total <= 286720, `boot.min.js.br + game.min.js.br = ${total} > 286720`);
    assert.ok(fs.existsSync(path.join(distDir, 'sanctum-ui.min.js')), 'sanctum-ui.min.js missing');
    assert.ok(fs.existsSync(sanctumBr), 'sanctum-ui.min.js.br missing');
    assert.ok(fs.existsSync(sanctumCssBr), 'sanctum-ui.min.css.br missing');
});

console.log(`PASS: test_v14_4_sanctum_ui.js (${passed}/${passed} checks)`);
