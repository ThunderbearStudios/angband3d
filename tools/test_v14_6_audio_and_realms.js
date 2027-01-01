#!/usr/bin/env node
/**
 * tools/test_v14_6_audio_and_realms.js
 *
 * Behavioral regression suite for v14.6 Audio, Multi-Anchor Popovers,
 * FrogComposband Native Dispatch/Kickback Guard, Birth/Spells Resilience,
 * Adventurer's Guide URL/DOM Safety, DemoPlayer NaN Clamping, and PUB-PII-01.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'server', 'public');

let totalTests = 0;
let passedTests = 0;

function test(name, fn) {
    totalTests++;
    try {
        fn();
        passedTests++;
        console.log(`  PASS: ${name}`);
    } catch (err) {
        console.error(`  FAIL: ${name}\n    ${err && err.stack ? err.stack : err}`);
        throw err;
    }
}

async function asyncTest(name, fn) {
    totalTests++;
    try {
        await fn();
        passedTests++;
        console.log(`  PASS: ${name}`);
    } catch (err) {
        console.error(`  FAIL: ${name}\n    ${err && err.stack ? err.stack : err}`);
        throw err;
    }
}

function readPublic(relPath) {
    return fs.readFileSync(path.join(PUBLIC_DIR, relPath), 'utf8');
}

function createMemoryStorage(initial = {}) {
    const store = new Map(Object.entries(initial));
    return {
        getItem(k) { return store.has(k) ? String(store.get(k)) : null; },
        setItem(k, v) { store.set(String(k), String(v)); },
        removeItem(k) { store.delete(String(k)); },
        clear() { store.clear(); }
    };
}

function createMockElement(tagName = 'div', id = '') {
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    const style = {
        setProperty(k, v) { this[k] = String(v); },
        removeProperty(k) { delete this[k]; }
    };
    const children = [];
    const dataset = {};
    let _textContent = '';
    let _value = '';
    if (id) attrs.set('id', id);

    const el = {
        tagName: String(tagName).toUpperCase(),
        get id() { return attrs.get('id') || ''; },
        set id(v) { attrs.set('id', String(v)); },
        style,
        dataset,
        children,
        parentNode: null,
        isConnected: true,
        offsetWidth: 352,
        offsetHeight: 240,
        scrollTop: 0,
        options: [],
        selectedIndex: 0,
        _rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
        getBoundingClientRect() { return { ...this._rect }; },
        get href() { return attrs.has('href') ? attrs.get('href') : ''; },
        set href(v) { attrs.set('href', String(v == null ? '' : v)); },
        get value() { return _value; },
        set value(v) { _value = String(v == null ? '' : v); },
        get textContent() {
            if (children.length === 0) return _textContent;
            return _textContent + children.map(c => c.textContent || '').join('');
        },
        set textContent(v) {
            children.length = 0;
            _textContent = String(v == null ? '' : v);
        },
        classList: {
            add(...names) { names.forEach(n => classes.add(n)); },
            remove(...names) { names.forEach(n => classes.delete(n)); },
            toggle(n, force) {
                if (force === undefined) {
                    if (classes.has(n)) { classes.delete(n); return false; }
                    classes.add(n); return true;
                }
                if (force) classes.add(n); else classes.delete(n);
                return Boolean(force);
            },
            contains(n) { return classes.has(n); }
        },
        setAttribute(k, v) {
            const key = String(k);
            const val = String(v);
            attrs.set(key, val);
            if (key === 'class') {
                classes.clear();
                val.split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
            } else if (key.startsWith('data-')) {
                const dk = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                dataset[dk] = val;
            }
        },
        getAttribute(k) { return attrs.has(String(k)) ? attrs.get(String(k)) : null; },
        hasAttribute(k) { return attrs.has(String(k)); },
        removeAttribute(k) { attrs.delete(String(k)); },
        appendChild(node) {
            if (node && typeof node === 'object') {
                node.parentNode = this;
                children.push(node);
            }
            return node;
        },
        append(...nodes) {
            for (const n of nodes) {
                if (typeof n === 'string') {
                    this.appendChild({ nodeType: 3, textContent: n, parentNode: this, children: [] });
                } else if (n) {
                    this.appendChild(n);
                }
            }
        },
        replaceChildren(...nodes) {
            children.length = 0;
            _textContent = '';
            this.append(...nodes);
        },
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        removeEventListener(type, fn) {
            const arr = listeners.get(type);
            if (!arr) return;
            const i = arr.indexOf(fn);
            if (i >= 0) arr.splice(i, 1);
        },
        dispatchEvent(ev) {
            const e = ev || { type: '' };
            if (!e.target) e.target = this;
            if (!e.preventDefault) e.preventDefault = () => {};
            if (!e.stopPropagation) e.stopPropagation = () => {};
            const arr = listeners.get(e.type) || [];
            for (const fn of [...arr]) fn.call(this, e);
            return true;
        },
        click() { this.dispatchEvent({ type: 'click', target: this }); },
        focus() { this._focused = true; },
        contains(other) {
            if (other === this) return true;
            return children.some(c => typeof c.contains === 'function' && c.contains(other));
        },
        matches(sel) {
            if (sel === ':popover-open') return classes.has(':popover-open') || classes.has('is-open');
            return false;
        },
        closest(sel) {
            const parts = String(sel).split(',').map(s => s.trim());
            let cur = this;
            while (cur) {
                for (const p of parts) {
                    if (p.startsWith('#') && cur.id === p.slice(1)) return cur;
                    if (p.startsWith('.') && cur.classList && cur.classList.contains(p.slice(1))) return cur;
                    if (p.startsWith('[') && p.endsWith(']') && cur.hasAttribute && cur.hasAttribute(p.slice(1, -1))) return cur;
                }
                cur = cur.parentNode;
            }
            return null;
        },
        querySelector(sel) {
            return this.querySelectorAll(sel)[0] || null;
        },
        querySelectorAll(sel) {
            const out = [];
            const matchOne = (node, part) => {
                if (!node || !node.classList) return false;
                if (part.startsWith('#')) return node.id === part.slice(1);
                const dotIdx = part.indexOf('.');
                const brIdx = part.indexOf('[');
                if (part.startsWith('.')) {
                    const cls = brIdx > 0 ? part.slice(1, brIdx) : part.slice(1);
                    if (!node.classList.contains(cls)) return false;
                    if (brIdx > 0) {
                        const attr = part.slice(brIdx + 1, -1);
                        return node.hasAttribute(attr);
                    }
                    return true;
                }
                if (dotIdx > 0) {
                    const tag = part.slice(0, dotIdx).toUpperCase();
                    const cls = part.slice(dotIdx + 1);
                    return node.tagName === tag && node.classList.contains(cls);
                }
                if (brIdx > 0) {
                    const tag = part.slice(0, brIdx).toUpperCase();
                    const attr = part.slice(brIdx + 1, -1);
                    return node.tagName === tag && node.hasAttribute(attr);
                }
                return node.tagName === part.toUpperCase();
            };
            const parts = String(sel).trim().split(/\s+/);
            const walk = (node) => {
                for (const c of (node.children || [])) {
                    if (parts.length === 1 && matchOne(c, parts[0])) out.push(c);
                    else if (parts.length === 2 && matchOne(c, parts[1])) out.push(c);
                    walk(c);
                }
            };
            walk(this);
            return out;
        }
    };
    return el;
}

function createDomSandbox(opts = {}) {
    const byId = new Map();
    const docListeners = new Map();
    const winListeners = new Map();
    const body = createMockElement('body', '');
    const documentElement = createMockElement('html', '');
    const head = createMockElement('head', '');
    const document = {
        readyState: 'complete',
        body,
        head,
        documentElement,
        activeElement: body,
        createElement(tag) { return createMockElement(tag); },
        createElementNS(_ns, tag) { return createMockElement(tag); },
        createTextNode(text) { return { nodeType: 3, textContent: String(text == null ? '' : text), children: [] }; },
        getElementById(id) {
            const key = String(id);
            if (byId.has(key)) return byId.get(key);
            const findId = (node) => {
                if (!node) return null;
                if (node.id === key) return node;
                for (const c of (node.children || [])) {
                    const hit = findId(c);
                    if (hit) return hit;
                }
                return null;
            };
            for (const rootEl of byId.values()) {
                const hit = findId(rootEl);
                if (hit) return hit;
            }
            return findId(body);
        },
        querySelector(sel) {
            if (sel.startsWith('#') && !sel.includes(' ')) return byId.get(sel.slice(1)) || null;
            return this.querySelectorAll(sel)[0] || null;
        },
        querySelectorAll(sel) {
            if (sel.startsWith('#')) {
                const parts = sel.split(/\s+/);
                const rootEl = byId.get(parts[0].slice(1));
                if (!rootEl) return [];
                if (parts.length === 1) return [rootEl];
                return rootEl.querySelectorAll(parts.slice(1).join(' '));
            }
            const all = new Set();
            for (const el of byId.values()) {
                if (sel.startsWith('.')) {
                    const brIdx = sel.indexOf('[');
                    const cls = brIdx > 0 ? sel.slice(1, brIdx) : sel.slice(1);
                    if (el.classList.contains(cls)) {
                        if (brIdx < 0 || el.hasAttribute(sel.slice(brIdx + 1, -1))) all.add(el);
                    }
                }
                for (const sub of el.querySelectorAll(sel)) all.add(sub);
            }
            for (const sub of body.querySelectorAll(sel)) all.add(sub);
            return Array.from(all);
        },
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, []);
            docListeners.get(type).push(fn);
        },
        removeEventListener(type, fn) {
            const arr = docListeners.get(type);
            if (!arr) return;
            const i = arr.indexOf(fn);
            if (i >= 0) arr.splice(i, 1);
        },
        dispatchEvent(ev) {
            const arr = docListeners.get(ev.type) || [];
            for (const fn of [...arr]) fn.call(document, ev);
            return true;
        }
    };

    const headOrigAppend = head.appendChild.bind(head);
    head.appendChild = (node) => {
        headOrigAppend(node);
        if (node && node.tagName === 'SCRIPT' && typeof node.onload === 'function') {
            setTimeout(() => { try { node.onload(); } catch (_) {} }, 0);
        }
        return node;
    };

    const registerEl = (id, tag = 'div') => {
        const el = createMockElement(tag, id);
        byId.set(id, el);
        return el;
    };

    const storage = createMemoryStorage(opts.storage || {});
    const origin = opts.origin || 'https://yasd3d.com';
    const window = {
        location: { origin, href: `${origin}/`, protocol: 'https:', port: '', hostname: 'yasd3d.com', search: '', hash: '' },
        innerWidth: opts.innerWidth || 1280,
        innerHeight: opts.innerHeight || 720,
        localStorage: storage,
        document,
        navigator: { userAgent: 'NodeTest', userActivation: { hasBeenActive: true }, connection: { saveData: false } },
        addEventListener(type, fn) {
            if (!winListeners.has(type)) winListeners.set(type, []);
            winListeners.get(type).push(fn);
        },
        removeEventListener(type, fn) {
            const arr = winListeners.get(type);
            if (!arr) return;
            const i = arr.indexOf(fn);
            if (i >= 0) arr.splice(i, 1);
        },
        dispatchEvent(ev) {
            const arr = winListeners.get(ev.type) || [];
            for (const fn of [...arr]) fn.call(window, ev);
            return true;
        },
        matchMedia() { return { matches: false }; },
        getComputedStyle() { return { display: 'none' }; },
        requestAnimationFrame() { return 1; },
        cancelAnimationFrame() {}
    };
    window.window = window;

    return { window, document, storage, registerEl, byId };
}

function createMockAudioCtx() {
    let curTime = 10.0;
    const makeParam = (initVal = 1.0) => {
        const calls = [];
        const p = {
            value: initVal,
            calls,
            setValueAtTime(v, t) { this.value = v; calls.push(['setValueAtTime', v, t]); },
            linearRampToValueAtTime(v, t) { this.value = v; calls.push(['linearRampToValueAtTime', v, t]); },
            setTargetAtTime(v, t, tc) { this.value = v; calls.push(['setTargetAtTime', v, t, tc]); },
            cancelScheduledValues(t) { calls.push(['cancelScheduledValues', t]); },
            cancelAndHoldAtTime(t) { calls.push(['cancelAndHoldAtTime', t]); }
        };
        return p;
    };
    const makeNode = (kind) => ({
        kind,
        connections: [],
        disconnected: false,
        connect(dest) { this.connections.push(dest); return dest; },
        disconnect() { this.disconnected = true; }
    });
    const ctx = {
        state: 'running',
        sampleRate: 44100,
        get currentTime() { return curTime; },
        set currentTime(v) { curTime = v; },
        destination: makeNode('destination'),
        resume: () => Promise.resolve(),
        createGain() {
            const n = makeNode('gain');
            n.gain = makeParam(1.0);
            return n;
        },
        createDynamicsCompressor() {
            const n = makeNode('compressor');
            n.threshold = makeParam(-24);
            n.knee = makeParam(30);
            n.ratio = makeParam(12);
            n.attack = makeParam(0.003);
            n.release = makeParam(0.25);
            return n;
        },
        createConvolver() {
            const n = makeNode('convolver');
            n.buffer = null;
            return n;
        },
        createBiquadFilter() {
            const n = makeNode('filter');
            n.type = 'lowpass';
            n.frequency = makeParam(350);
            n.Q = makeParam(1);
            return n;
        },
        createBuffer(ch, len, sr) {
            const chans = Array.from({ length: ch }, () => new Float32Array(len));
            return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData(i) { return chans[i]; } };
        },
        createBufferSource() {
            const n = makeNode('bufferSource');
            n.buffer = null;
            n.loop = false;
            n.onended = null;
            n.startCalls = [];
            n.stopCalls = [];
            n.start = (t = 0) => { n.startCalls.push(t); };
            n.stop = (t) => { n.stopCalls.push(t); };
            return n;
        }
    };
    return ctx;
}

function createMockAudioClass(createdList) {
    return class MockAudio {
        constructor(src = '') {
            this.src = src;
            this.preload = 'auto';
            this.volume = 1.0;
            this.muted = false;
            this.loop = false;
            this.paused = true;
            this.currentTime = 0;
            this.duration = 120;
            this.playbackRate = 1.0;
            this.preservesPitch = true;
            this.playCount = 0;
            this.pauseCount = 0;
            this.loadCount = 0;
            this.onended = null;
            this.onerror = null;
            this._listeners = {};
            if (createdList) createdList.push(this);
        }
        addEventListener(type, fn) {
            if (!this._listeners[type]) this._listeners[type] = [];
            this._listeners[type].push(fn);
        }
        play() {
            this.paused = false;
            this.playCount++;
            return Promise.resolve();
        }
        pause() {
            this.paused = true;
            this.pauseCount++;
        }
        load() {
            this.loadCount++;
        }
    };
}

async function runAll() {
    console.log('Running v14.6 Audio, Multi-Anchor, Realms & Security Tests...');

    // 1. audio_popover_multi_anchor
    test('audio_popover_multi_anchor', () => {
        const tokensCss = readPublic('css/tokens.css');
        const supportsRe = /@supports\s*\(anchor-name:\s*--x\)\s*and\s*\(position-area:\s*block-end\)\s*\{([\s\S]*?)\n\s*\}/;
        const m = tokensCss.match(supportsRe);
        assert.ok(m, 'tokens.css must contain @supports (anchor-name: --x) and (position-area: block-end) block');
        const supportsBody = m[1];
        for (const anchorVar of ['--yasd-audio-hud', '--yasd-audio-menu', '--yasd-audio-global', '--yasd-audio-term', '--yasd-audio-sanctum']) {
            assert.ok(supportsBody.includes(anchorVar), `tokens.css @supports block must define ${anchorVar}`);
        }

        const indexHtml = readPublic('index.html');
        assert.match(indexHtml, /<div[^>]+id="quick-volume-popover"[^>]+role="dialog"/, '#quick-volume-popover must have role="dialog"');
        assert.ok(indexHtml.includes('id="btn-menu-settings"'), '#btn-menu-settings must exist in index.html');

        const { window, document, registerEl } = createDomSandbox({ innerWidth: 1280, innerHeight: 720 });
        const qvp = registerEl('quick-volume-popover', 'div');
        qvp.classList.add('hidden');
        const triggers = [
            registerEl('btn-sound-config', 'button'),
            registerEl('btn-menu-audio-settings', 'button'),
            registerEl('btn-global-audio-config', 'button'),
            registerEl('btn-term-audio-config', 'button'),
            registerEl('btn-sanctum-audio-config', 'button')
        ];
        triggers[0]._rect = { top: 12, bottom: 44, left: 1120, right: 1156, width: 36, height: 32 };
        triggers[1]._rect = { top: 24, bottom: 56, left: 980, right: 1080, width: 100, height: 32 };
        const zeroAnchor = createMockElement('button', 'btn-zero');
        zeroAnchor._rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };

        class MockHTMLElement {}
        const ctx = vm.createContext({
            window,
            document,
            HTMLElement: MockHTMLElement,
            HTMLDialogElement: function () {},
            HTMLButtonElement: function () {},
            CSS: { supports: () => true },
            getComputedStyle: window.getComputedStyle,
            WeakMap, Set, Map, Array, Object, Math, Promise, Number, String, Boolean, Error,
            setTimeout, clearTimeout
        });
        ctx.self = ctx;
        const api = vm.runInContext(readPublic('js/web-primitives.js') + '; YasdWebPrimitives;', ctx);

        // Valid rect fallback positioning
        api.positionPopoverFallback(qvp, triggers[0], true);
        assert.strictEqual(qvp.classList.contains('yasd-popover-fallback'), true);
        assert.strictEqual(qvp.style.top, '52px', 'valid anchor at bottom=44 places popover at top=52px');
        assert.strictEqual(qvp.style.right, '124px', 'valid anchor at right=1156 places popover at right=124px');

        // Zero-width rect clamped fallback
        api.positionPopoverFallback(qvp, zeroAnchor, true);
        assert.strictEqual(qvp.classList.contains('yasd-popover-fallback'), true);
        assert.strictEqual(qvp.style.top, '56px', 'zero-width anchor must clamp to top: 56px');
        assert.strictEqual(qvp.style.right, '12px', 'zero-width anchor must clamp to right: 12px');
        assert.strictEqual(qvp.style.left, 'auto');
        assert.strictEqual(qvp.style.bottom, 'auto');

        // syncAudioTriggerState via openPopover & close
        api.initPopovers();
        api.openPopover(qvp, triggers[1]);
        assert.strictEqual(triggers[1].getAttribute('aria-expanded'), 'true', 'active trigger must have aria-expanded=true');
        for (const sib of [triggers[0], triggers[2], triggers[3], triggers[4]]) {
            assert.strictEqual(sib.getAttribute('aria-expanded'), 'false', 'sibling trigger must have aria-expanded=false');
        }
        api.openPopover(qvp, triggers[3]);
        assert.strictEqual(triggers[3].getAttribute('aria-expanded'), 'true', 'new active trigger must become aria-expanded=true');
        assert.strictEqual(triggers[1].getAttribute('aria-expanded'), 'false', 'previous trigger must reset to aria-expanded=false');
        qvp.dispatchEvent({ type: 'toggle', newState: 'closed' });
        for (const t of triggers) {
            assert.strictEqual(t.getAttribute('aria-expanded'), 'false', 'closing popover must clear all aria-expanded flags');
        }
    });

    // 2. audio_crossfade_and_playhead
    test('audio_crossfade_and_playhead', () => {
        const { window, document, storage } = createDomSandbox({
            storage: { angband_chronicle_reverb: '0.9' }
        });
        const mockCtx = createMockAudioCtx();
        const createdAudios = [];
        const MockAudio = createMockAudioClass(createdAudios);
        const savedPlayheads = [];
        const consumedPlayheads = [];

        class MockAudioDirector {
            saveExplorationPlayhead(trackId, t) { savedPlayheads.push({ trackId, t }); }
            consumeSavedPlayhead(trackId) { consumedPlayheads.push(trackId); return 0; }
        }

        const intervals = [];
        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            Audio: MockAudio,
            AudioContext: function () { return mockCtx; },
            AudioDirector: MockAudioDirector,
            AbortController,
            URLSearchParams,
            performance: { now: () => 1000 },
            setInterval(fn, ms) { const id = { fn, ms, cleared: false }; intervals.push(id); return id; },
            clearInterval(id) { if (id) id.cleared = true; },
            setTimeout, clearTimeout,
            Math, Number, String, Boolean, Array, Object, Promise, Map, Set, Proxy, Reflect, Date, Error,
            parseFloat, parseInt, isNaN, encodeURI, console
        });
        ctx.window.AudioContext = ctx.AudioContext;
        ctx.window.Audio = MockAudio;
        ctx.self = ctx;

        try {
            vm.runInContext(readPublic('js/audio.js'), ctx);
            vm.runInContext(readPublic('js/audio-ambience.js'), ctx);
            vm.runInContext(readPublic('js/chronicle/chronicle-audio.js'), ctx);

            const se = new window.SoundEngine();
            se.init();
            assert.ok(se.masterCompressor && se.safetyLimiter && se.masterGain, 'SoundEngine must initialize compressor, safetyLimiter, and masterGain');
            assert.ok(se.masterCompressor.connections.includes(se.safetyLimiter), 'masterCompressor must connect to safetyLimiter');
            assert.ok(se.safetyLimiter.connections.includes(se.masterGain), 'safetyLimiter must connect to masterGain');
            assert.ok(se.masterGain.connections.includes(mockCtx.destination), 'masterGain must connect to destination');
            assert.strictEqual(se.safetyLimiter.threshold.value, -1, 'safetyLimiter threshold must be -1 dB');
            assert.strictEqual(se.safetyLimiter.ratio.value, 20, 'safetyLimiter ratio must be 20:1');

            const revOut = se.setReverbLevel(0.5);
            assert.strictEqual(revOut, 0.5);
            assert.strictEqual(se.reverbLevel, 0.5);
            const expectedWet = (se._acousticBaseWet || 0.22) * 0.5;
            assert.ok(Math.abs(se.reverbWetGain.gain.value - expectedWet) < 1e-6, 'reverbWetGain must ramp to baseWet * 0.5');

            // Playhead saved under OUTGOING prevTrackId
            se.playMusicTrack('yasd_theme', true);
            const deckA = se._activeThemeDeck;
            deckA.paused = false;
            deckA.currentTime = 17.5;
            se._themeActuallyPlaying = true;
            se.playMusicTrack('town_cloudancer', true);
            assert.strictEqual(savedPlayheads.length, 1, 'playMusicTrack must save playhead when switching active track');
            assert.strictEqual(savedPlayheads[0].trackId, 'yasd_theme', 'playhead must be saved under OUTGOING prevTrackId');
            assert.strictEqual(savedPlayheads[0].t, 17.5);
            assert.strictEqual(consumedPlayheads[0], 'town_cloudancer');

            // AudioAmbience routing & clock-accurate stopGraph
            const ambienceSrc = readPublic('js/audio-ambience.js');
            const stopGraphMatch = ambienceSrc.match(/function stopGraph\([\s\S]*?\n\s*\}/);
            assert.ok(stopGraphMatch && !stopGraphMatch[0].includes('setTimeout'), 'audio-ambience stopGraph must use audio-clock stop, not setTimeout');
            const createdNodes = [];
            const origCreateGain = mockCtx.createGain.bind(mockCtx);
            const origCreateBufSrc = mockCtx.createBufferSource.bind(mockCtx);
            mockCtx.createGain = () => { const g = origCreateGain(); createdNodes.push(g); return g; };
            mockCtx.createBufferSource = () => { const s = origCreateBufSrc(); createdNodes.push(s); return s; };

            ctx.AudioAmbience.sync(se, 'angband', 5);
            const ambSrc = createdNodes.find(n => n.kind === 'bufferSource');
            const ambGain = createdNodes.find(n => n.kind === 'gain');
            assert.ok(ambSrc && ambGain, 'AudioAmbience must create bufferSource and gain nodes');
            assert.ok(ambGain.connections.includes(se.masterCompressor), 'AudioAmbience gain must connect to masterCompressor');
            assert.strictEqual(ambGain.connections.includes(se.masterGain), false, 'AudioAmbience must NOT connect directly to masterGain');

            ctx.AudioAmbience.sync(se, 'angband', 0);
            assert.ok(ambGain.gain.calls.some(c => c[0] === 'cancelAndHoldAtTime' || c[0] === 'cancelScheduledValues'), 'stopGraph must capture/hold pre-cancel gain value');
            assert.strictEqual(ambSrc.stopCalls.length, 1, 'stopGraph must schedule audio-clock stop(t)');
            assert.ok(ambSrc.stopCalls[0] > mockCtx.currentTime, 'stopGraph stop time must be after currentTime');
            assert.strictEqual(typeof ambSrc.onended, 'function', 'stopGraph must attach onended cleanup');
            ambSrc.onended();
            assert.strictEqual(ambSrc.disconnected, true, 'onended must disconnect source node');
            assert.strictEqual(ambGain.disconnected, true, 'onended must disconnect gain node');

            // ChronicleAudioRouter reverb clamp + ducking while muted
            const ca = new window.ChronicleAudioRouter();
            assert.strictEqual(ca.reverbWet, 0.35, 'ChronicleAudio constructor must clamp stored 0.9 reverbWet to <= 0.35');
            ca.setReverbVolume(0.95);
            assert.strictEqual(ca.reverbWet, 0.35, 'setReverbVolume(0.95) must clamp reverbWet to <= 0.35');

            ca.soundEngine = se;
            se.setMute(true);
            ca.duckGameAudio(true);
            assert.strictEqual(se._duckingMultiplier, 0.35);
            assert.strictEqual(se._activeThemeDeck.volume, 0);
            ca.duckGameAudio(false);
            assert.strictEqual(se._duckingMultiplier, 1.0);
            assert.strictEqual(se._activeThemeDeck.volume, 0, 'unducking while muted must NEVER restore deck.volume > 0');
            assert.strictEqual(se._standbyThemeDeck.volume, 0);
        } finally {
            for (const iv of intervals) iv.cleared = true;
        }
    });

    // 3. audio_muted_crossfade_stays_silent
    await asyncTest('audio_muted_crossfade_stays_silent', async () => {
        const { window, document, storage } = createDomSandbox();
        const mockCtx = createMockAudioCtx();
        const createdAudios = [];
        const MockAudio = createMockAudioClass(createdAudios);
        const intervals = [];

        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            Audio: MockAudio,
            AudioContext: function () { return mockCtx; },
            AbortController,
            URLSearchParams,
            performance: { now: () => 2000 },
            setInterval(fn, ms) { const id = { fn, ms, cleared: false }; intervals.push(id); return id; },
            clearInterval(id) { if (id) id.cleared = true; },
            setTimeout, clearTimeout,
            Math, Number, String, Boolean, Array, Object, Promise, Map, Set, Proxy, Reflect, Date, Error,
            parseFloat, parseInt, isNaN, encodeURI, console
        });
        ctx.window.AudioContext = ctx.AudioContext;
        ctx.window.Audio = MockAudio;
        ctx.self = ctx;

        try {
            vm.runInContext(readPublic('js/audio.js'), ctx);
            vm.runInContext(readPublic('js/chronicle/chronicle-audio.js'), ctx);

            const se = new window.SoundEngine();
            se.playMusicTrack('yasd_theme', true);
            const active = se._activeThemeDeck;
            const standby = se._standbyThemeDeck;
            active.paused = false;
            active.currentTime = 10.0;
            se._themeActuallyPlaying = true;

            // Begin crossfade to second track
            se.playMusicTrack('town_cloudancer', true);
            assert.strictEqual(se._themeCrossfading, true, 'crossfade should start while unmuted');
            const standbyPlayCountBeforeMute = standby.playCount;

            // Mute both master and music
            se.setMute(true);
            se.setMusicMute(true);
            assert.strictEqual(se._themeCrossfading, false, '_themeCrossfading must become false on mute');
            assert.strictEqual(standby.paused, true, 'standby deck must be paused on mute');
            assert.strictEqual(standby.volume, 0, 'standby deck volume must be 0 on mute');
            assert.strictEqual(active.volume, 0, 'active deck volume must be 0 on mute');

            // Exercise _startThemeLoopMonitor tick inside crossfade window while muted
            se._themeMode = 'menu';
            active.paused = false;
            active.currentTime = 64.0;
            se._startThemeLoopMonitor();
            const loopTimer = intervals[intervals.length - 1];
            assert.ok(loopTimer && typeof loopTimer.fn === 'function', '_startThemeLoopMonitor must register timer');
            loopTimer.fn();
            assert.strictEqual(standby.playCount, standbyPlayCountBeforeMute, 'loop monitor while muted must NEVER call standby.play()');
            assert.strictEqual(standby.volume, 0, 'standby volume must remain 0');
            assert.strictEqual(active.volume, 0, 'active volume must remain 0');

            // Chronicle Tier-2 <audio> fallback when soundEngine.enabled === false
            const ca = new window.ChronicleAudioRouter();
            ca.enabled = true;
            ca.voiceVolume = 0.85;
            ca.ctx = null;
            ca.voiceMasterGain = null;
            ca.ensureAudioGraph = () => {};
            ca.soundEngine = { enabled: false, masterVolume: 0.9 };
            const p = ca.playNeuralAudio('Test narration', 'narrator');
            for (let i = 0; i < 6 && !ca.currentAudio; i++) {
                await new Promise((r) => setTimeout(r, 0));
            }
            const tier2Audio = ca.currentAudio;
            assert.ok(tier2Audio, 'Chronicle Tier-2 <audio> element must be created when Web Audio ctx is null');
            assert.strictEqual(tier2Audio.volume, 0, 'Tier-2 <audio> fallback must have volume === 0 when soundEngine.enabled === false');
            if (typeof tier2Audio.onended === 'function') tier2Audio.onended();
            await p;
        } finally {
            for (const iv of intervals) iv.cleared = true;
        }
    });

    // 4. fcb_dispatch_and_kickback_guard
    test('fcb_dispatch_and_kickback_guard', () => {
        const CommandDispatcher = require('../server/public/js/command-dispatcher');
        const sent = [];
        const makeFcbPromptFrame = (seq, activeTab) => {
            const line = 'Pack | Equip | Quiver | Floor';
            const ranges = { pack: [0, 4], equip: [7, 12], quiver: [15, 21], floor: [24, 29] };
            let aHex = '';
            const [s0, s1] = ranges[activeTab];
            for (let i = 0; i < line.length; i++) {
                aHex += (i >= s0 && i < s1) ? '0f' : '08';
            }
            return {
                seq,
                realm: 'frogcomposband',
                phase: 'play',
                ui: { awaiting_command: false, overlay: 0, more: false, prompt: { kind: 'item', text: 'Examine which item?' } },
                term: { rows: [{ g: 'Examine which item?' }, { g: line, a: aHex }, { g: 'z) Scroll of Light' }], cy: 0 }
            };
        };

        let frame = {
            seq: 1, realm: 'frogcomposband', phase: 'play',
            ui: { awaiting_command: true, overlay: 0, more: false },
            term: { rows: [{ g: '' }], cy: 0 }
        };
        const disp = CommandDispatcher.create({
            getRealm: () => 'frogcomposband',
            getLastFrame: () => frame,
            sendKey: (k) => sent.push(k)
        });

        const transitions = [
            ['pack', 'equip', 'C-e'],
            ['equip', 'quiver', 'C-q'],
            ['quiver', 'floor', 'C-f'],
            ['floor', 'pack', 'C-p']
        ];
        for (const [fromTab, toTab, expectedSwitch] of transitions) {
            sent.length = 0;
            frame = { seq: 10, realm: 'frogcomposband', phase: 'play', ui: { awaiting_command: true, overlay: 0, more: false }, term: { rows: [{ g: '' }], cy: 0 } };
            disp.run({ verb: 'examine', item: { letter: 'a', name: 'Ration of Food', source: toTab }, source: toTab }, { realm: 'frogcomposband' });
            assert.deepStrictEqual(sent, ['I']);
            frame = makeFcbPromptFrame(11, fromTab);
            disp.onFrame(frame);
            assert.strictEqual(sent[1], expectedSwitch, `FCB ${fromTab} -> ${toTab} must emit ${expectedSwitch}, got ${sent[1]}`);
            assert.ok(!sent.includes('|') && !sent.includes('/'), `FCB colonless tab bar must never emit | or / (${JSON.stringify(sent)})`);
            disp.cancel('test-reset');
        }

        // input.js sendMovementKey kickback guard for frogcomposband
        const { window, document, storage } = createDomSandbox();
        const inputCtx = vm.createContext({
            window,
            document,
            localStorage: storage,
            performance: { now: () => 5000 },
            Math, Number, String, Boolean, Array, Object, Set, Map, Date, Error, console
        });
        inputCtx.self = inputCtx;
        vm.runInContext(readPublic('js/input.js'), inputCtx);
        const camTargets = [];
        const dungeonStub = {
            cellSize: 4,
            eyeHeight: 1.7,
            playerWaterYOffset: 0,
            isStepping: false,
            stepTime: 0,
            featureDefs: { 25: { passable: true }, 7: { passable: true }, 33: { passable: true }, 1: { passable: true } },
            currentCamPos: { copy() {} },
            targetCamPos: { set(x, y, z) { camTargets.push({ x, y, z }); } },
            snapCameraToDefault() {},
            turn() {}
        };
        const sentMoves = [];
        const mapRows = [
            { f: '00' + '19' + '07' }, // (1,0)=25 (Tree), (2,0)=7 (Store)
            { f: '01' + '01' + '21' }  // (0,1)=1 (Floor), (1,1)=1 (Player), (2,1)=33 (Specialty Building)
        ];
        const fakeFrame = { realm: 'frogcomposband', seq: 42, player: { x: 1, y: 1 }, map: { rows: mapRows }, monsters: [] };
        const ic = Object.create(window.InputController.prototype);
        ic.network = { sendKey: (k) => sentMoves.push(k) };
        ic._fallbackNetwork = ic.network;
        ic.dungeon = dungeonStub;
        ic.realm = 'frogcomposband';
        ic.app = { lastFrame: fakeFrame, getActiveRealm: () => 'frogcomposband' };
        ic.getFeatAt = (map, x, y) => {
            const hex = (map.rows[y] && map.rows[y].f) || '';
            return parseInt(hex.slice(x * 2, x * 2 + 2), 16) || 0;
        };

        ic.sendMovementKey('up');
        assert.strictEqual(camTargets.length, 0, 'FCB Tree (25) must NOT optimistically advance camera');
        assert.strictEqual(dungeonStub.isStepping, false);

        ic.sendMovementKey('pageup');
        assert.strictEqual(camTargets.length, 0, 'FCB Store (7) must NOT optimistically advance camera');
        assert.strictEqual(dungeonStub.isStepping, false);

        ic.sendMovementKey('right');
        assert.strictEqual(camTargets.length, 0, 'FCB Specialty Building (33) must NOT optimistically advance camera');
        assert.strictEqual(dungeonStub.isStepping, false);

        // Positive control: normal floor (1) advances
        ic.sendMovementKey('left');
        assert.strictEqual(camTargets.length, 1, 'Normal floor (1) must advance optimistic camera');
        assert.strictEqual(dungeonStub.isStepping, true);
    });

    // 5. spells_list_and_birth_resilience
    await asyncTest('spells_list_and_birth_resilience', async () => {
        const { window, document, storage, registerEl } = createDomSandbox();
        registerEl('loading-overlay', 'div');
        registerEl('terminal-container', 'div');
        registerEl('viewport-canvas', 'canvas');
        registerEl('minimap-canvas', 'canvas');
        registerEl('terminal-canvas', 'canvas');
        const sentAppKeys = [];
        const appTimers = [];
        class StubBridge {
            constructor() { this.currentChar = 'Hero'; this.currentSave = null; }
            connect() {}
            disconnect() {}
            sendKey(k) { sentAppKeys.push(k); }
            listSaves() { return Promise.resolve([]); }
        }
        class StubHUD {
            constructor() { this.pingBadge = null; }
            setPing() {}
            setStatus() {}
            resetMessages() {}
            update() {}
        }
        class StubTerminal {
            constructor(_id, onKey) { this.onKey = onKey; }
            resize() {}
            render() {}
            decodeText(s) { return s; }
        }
        class StubInput {
            constructor() { this.quickActions = {}; }
            setTerminalMode() {}
            attachDungeon() {}
            updateTouchLayout() {}
        }
        const screenCtxSrc = readPublic('js/screen-context.js');
        const appSrc = readPublic('js/app.js');
        const appCtx = vm.createContext({
            window,
            document,
            localStorage: storage,
            navigator: window.navigator,
            location: window.location,
            performance: { now: () => 1000 },
            URLSearchParams,
            Audio: createMockAudioClass(),
            Blob: function () {},
            WebHUD: StubHUD,
            WebTerminal: StubTerminal,
            InputController: StubInput,
            LocalGameBridge: StubBridge,
            GameNetwork: StubBridge,
            CommandDispatcher: require('../server/public/js/command-dispatcher'),
            setTimeout(fn, ms) { const t = setTimeout(fn, ms); appTimers.push(t); return t; },
            clearTimeout(t) { clearTimeout(t); },
            setInterval(fn, ms) { const t = setInterval(fn, ms); if (t.unref) t.unref(); appTimers.push(t); return t; },
            clearInterval(t) { clearInterval(t); },
            requestAnimationFrame: () => 1,
            cancelAnimationFrame: () => {},
            Math, Number, String, Boolean, Array, Object, Promise, Map, Set, Proxy, Reflect, Date, Error, JSON, RegExp,
            parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, console
        });
        window.HengTranslate = { loadAssets: () => Promise.resolve() };
        appCtx.self = appCtx;
        vm.runInContext(readPublic('js/audio.js'), appCtx);
        vm.runInContext(screenCtxSrc, appCtx);
        window.ScreenContext = appCtx.ScreenContext;
        vm.runInContext(appSrc, appCtx);

        try {
            const app = window.__app;
            assert.ok(app && app.network, 'app.js must initialize window.__app.network');
            app.network.onSpells({ list: [{ name: 'Magic Missile', mana: 1 }] });
            assert.deepStrictEqual(app.lastSpells, [{ name: 'Magic Missile', mana: 1 }], 'onSpells must ingest msg.list');
            app.network.onSpells({ spells: [{ name: 'Phase Door', mana: 2 }, { name: 'Cure Light', mana: 3 }] });
            assert.strictEqual(app.lastSpells.length, 2, 'onSpells must ingest msg.spells');
            assert.strictEqual(app.lastSpells[0].name, 'Phase Door');

            // Exercise Hengband quickBirthStatsLowered reset on birth restart / options
            app.setActiveRealm('hengband');
            await app.startGame({ realm: 'hengband', isNew: true, autoBirth: true, skipReview: true });
            sentAppKeys.length = 0;
            const makeTermFrame = (seq, lines) => ({
                seq, realm: 'hengband', phase: 'setup',
                ui: { overlay: 1, more: false, awaiting_command: false },
                term: { rows: lines.map(g => ({ g })), cursor: { x: 0, y: 0 } }
            });
            app.network.onFrame(makeTermFrame(1, ['Set minimum stats (Enter for goto next)']));
            assert.ok(sentAppKeys.length > 5 && sentAppKeys.includes('n') && sentAppKeys.includes('2'), 'first minimum stats prompt must lower stats via n/2');
            sentAppKeys.length = 0;
            app.network.onFrame(makeTermFrame(14, ['Set minimum stats (Enter for goto next) ']));
            assert.deepStrictEqual(sentAppKeys, ['escape'], 'second minimum stats prompt must send escape once quickBirthStatsLowered is true');
            sentAppKeys.length = 0;
            app.network.onFrame(makeTermFrame(15, ['Birth options (ESC:accept)']));
            assert.deepStrictEqual(sentAppKeys, ['escape']);
            sentAppKeys.length = 0;
            app.network.onFrame(makeTermFrame(16, ['Set minimum stats (Enter for goto next)']));
            assert.ok(sentAppKeys.includes('n') && sentAppKeys.includes('2'), 'returning to minimum stats after birth options must re-lower stats (quickBirthStatsLowered reset to false)');

            // Exercise hengband-en confirm prompts in birthConfirming
            app.confirmHeroBirth();
            sentAppKeys.length = 0;
            app.network.onFrame(makeTermFrame(30, ["['q'uit, 's'tart over, or Enter to continue]"]));
            assert.deepStrictEqual(sentAppKeys, ['enter'], 'confirmHeroBirth must recognize hengband-en embark confirm prompt');
            sentAppKeys.length = 0;
            app.network.onFrame(makeTermFrame(31, ['Are you sure you want to start? [y/n]']));
            assert.deepStrictEqual(sentAppKeys, ['y'], 'confirmHeroBirth must recognize hengband-en [y/n] / Are you sure confirm prompt');
            app.cancelQuickBirth();
        } finally {
            for (const t of appTimers) { clearTimeout(t); clearInterval(t); }
        }

        // 5b: dungeon3d-v2-pipeline.js awaitTasksWithTimeout
        let clearCount = 0;
        const v2Ctx = vm.createContext({
            setTimeout,
            clearTimeout(id) { clearCount++; return clearTimeout(id); },
            Promise, Array, Object, Math, Number, String, Boolean, Error, console
        });
        v2Ctx.self = v2Ctx;
        v2Ctx.globalThis = v2Ctx;
        const pipelineApi = vm.runInContext(readPublic('js/dungeon3d-v2-pipeline.js') + '; Dungeon3DV2Pipeline;', v2Ctx);

        let lateResult = null;
        const progressCalls = [];
        const fastTask = { name: 'fast-ktx2', promise: Promise.resolve('ok-fast') };
        let resolveSlow;
        const slowPromise = new Promise((res) => { resolveSlow = res; });
        const slowTask = { name: 'slow-glb', promise: slowPromise, onLateResolve: (val) => { lateResult = val; } };

        const tStart = Date.now();
        const resArr = await pipelineApi.awaitTasksWithTimeout([fastTask, slowTask], {
            timeoutMs: 30,
            onProgress: (done, total, name, timedOut) => progressCalls.push({ done, total, name, timedOut })
        });
        const elapsed = Date.now() - tStart;
        assert.ok(elapsed < 150, `awaitTasksWithTimeout must resolve promptly (<150ms), took ${elapsed}ms`);
        assert.deepStrictEqual(resArr, ['ok-fast', null]);
        assert.ok(clearCount >= 2, `clearTimeout must be called for tasks (count=${clearCount})`);
        assert.strictEqual(progressCalls.length, 2, 'onProgress must report completion for both tasks');
        assert.strictEqual(progressCalls[1].done, 2);

        await new Promise((r) => setTimeout(r, 25));
        resolveSlow('late-glb-scene');
        await new Promise((r) => setTimeout(r, 15));
        assert.strictEqual(lateResult, 'late-glb-scene', 'onLateResolve must receive resolved value when slow task settles later');
    });

    // 6. fcb_single_floor_never_leaks_letter
    test('fcb_single_floor_never_leaks_letter', () => {
        const CommandDispatcher = require('../server/public/js/command-dispatcher');
        const sent = [];

        // (a) Step 0 'g' responds with model.isIdle === true
        let frame = {
            seq: 1, realm: 'frogcomposband', phase: 'play',
            ui: { awaiting_command: true, overlay: 0, more: false },
            term: { rows: [{ g: '' }], cy: 0 }
        };
        const disp = CommandDispatcher.create({
            getRealm: () => 'frogcomposband',
            getLastFrame: () => frame,
            sendKey: (k) => sent.push(k)
        });
        disp.run({ verb: 'pickup', item: { letter: 'a', name: 'Potion of Healing', source: 'floor' }, source: 'floor' }, { realm: 'frogcomposband' });
        assert.deepStrictEqual(sent, ['g']);
        frame = {
            seq: 2, realm: 'frogcomposband', phase: 'play',
            ui: { awaiting_command: true, overlay: 0, more: false },
            term: { rows: [{ g: 'You have a Potion of Healing (f).' }], cy: 0 }
        };
        disp.onFrame(frame);
        assert.deepStrictEqual(sent, ['g'], 'isIdle=true after single-item g must emit ZERO follow-up keys');
        assert.strictEqual(disp.lastResult, 'Done');

        // (b) Step 0 'g' responds with fr.ui.more === true (model.isIdle === false)
        sent.length = 0;
        frame = {
            seq: 10, realm: 'frogcomposband', phase: 'play',
            ui: { awaiting_command: true, overlay: 0, more: false },
            term: { rows: [{ g: '' }], cy: 0 }
        };
        disp.run({ verb: 'pickup', item: { letter: 'a', name: 'Potion of Healing', source: 'floor' }, source: 'floor' }, { realm: 'frogcomposband' });
        assert.deepStrictEqual(sent, ['g']);
        frame = {
            seq: 11, realm: 'frogcomposband', phase: 'play',
            ui: { awaiting_command: false, overlay: 0, more: true },
            term: { rows: [{ g: 'You have a Potion of Healing (f). -more-' }], cy: 0 }
        };
        disp.onFrame(frame);
        assert.deepStrictEqual(sent, ['g'], 'fr.ui.more=true after g must emit ZERO follow-up keys (never C-f or targetLetter)');
        assert.strictEqual(disp.lastResult, 'Handoff');
    });

    // 7. guide_pdf_url_allowlist
    await asyncTest('guide_pdf_url_allowlist', async () => {
        const guideSrc = readPublic('js/adventurer-guide.js');
        assert.strictEqual(guideSrc.includes('.innerHTML'), false, 'adventurer-guide.js must have 0 .innerHTML occurrences');
        const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
        assert.strictEqual(emojiRe.test(guideSrc), false, 'adventurer-guide.js must have 0 Unicode emojis');

        const { window, document, registerEl } = createDomSandbox({ origin: 'https://yasd3d.com' });
        const body = registerEl('guide-body', 'div');
        for (let i = 0; i < 8; i++) {
            const tab = registerEl(`guide-tab-${i}`, 'div');
            tab.classList.add('guide-tab-content');
            body.appendChild(tab);
        }
        registerEl('guide-modal-title-text', 'div');
        registerEl('guide-active-realm-chip', 'span');
        registerEl('btn-guide-play-realm', 'button');
        registerEl('guide-global-search', 'input');

        const ctx = vm.createContext({
            window,
            document,
            fetch: async (url) => {
                if (url === '/api/help?realm=angband') {
                    return {
                        ok: true,
                        json: async () => ({
                            files: [
                                { name: 'general.txt', type: 'text', label: 'General' },
                                { name: 'manual.pdf', type: 'pdf', label: 'Manual PDF' }
                            ]
                        })
                    };
                }
                return { ok: true, json: async () => ({ content: 'Angband general help text' }) };
            },
            URL, RegExp, Math, Number, String, Boolean, Array, Object, Promise, Error, encodeURIComponent, console
        });
        ctx.self = ctx;
        vm.runInContext(guideSrc, ctx);
        const guide = window.AdventurerGuide;
        assert.ok(guide && typeof guide.render === 'function');

        const origRefs = guide.REALM_SURVIVAL_GUIDES.angband.refs.slice();
        try {
            guide.REALM_SURVIVAL_GUIDES.angband.refs.push({ name: 'Docs', url: 'https://yasd3d.com/docs', desc: 'Official docs' });
            guide.render('angband', { REALM_DATA: { angband: { name: 'Angband', shortName: 'Angband' } } });
            await new Promise((r) => setTimeout(r, 15));

            const tab7 = document.getElementById('guide-tab-7');
            const links = tab7.querySelectorAll('a');
            assert.ok(links.some(a => a.href === 'https://yasd3d.com/docs'), 'https://yasd3d.com/docs must pass allowlist and render as <a href>');

            const rawLink = tab7.querySelector('#guide-helpfile-raw-link');
            assert.ok(rawLink && rawLink.href === 'https://yasd3d.com/api/help?realm=angband&file=general.txt&raw=1', 'same-origin /api/help URL must pass allowlist');

            const tab0 = document.getElementById('guide-tab-0');
            const tab3 = document.getElementById('guide-tab-3');
            const hasStrongOrKbd = tab0.querySelectorAll('strong').length > 0 || tab3.querySelectorAll('kbd').length > 0 || tab7.querySelectorAll('strong').length > 0;
            assert.ok(hasStrongOrKbd, 'inline <strong>/<kbd> formatting must create real child DOM elements');
            assert.strictEqual(tab7.textContent.includes('<strong>'), false, 'raw literal <strong> text must not leak into DOM textContent');
        } finally {
            guide.REALM_SURVIVAL_GUIDES.angband.refs = origRefs;
        }
    });

    // 8. demo_player_nan_clamp
    test('demo_player_nan_clamp', () => {
        const { window, document, registerEl } = createDomSandbox();
        const modal = registerEl('demo-modal', 'div');
        const ribbon = createMockElement('div', '');
        ribbon.classList.add('demo-chapter-ribbon');
        const makePill = (val) => {
            const p = createMockElement('button', '');
            p.classList.add('demo-chapter-pill');
            p.setAttribute('data-time', val);
            ribbon.appendChild(p);
            return p;
        };
        const pillBad = makePill('not-a-number');
        const pillEmpty = makePill('');
        const pillNeg = makePill('-5');
        const pillValid = makePill('12.5');
        modal.appendChild(ribbon);

        const dpTimers = [];
        const ctx = vm.createContext({
            window,
            document,
            setTimeout(fn, ms) { const t = setTimeout(fn, ms); if (t.unref) t.unref(); dpTimers.push(t); return t; },
            clearTimeout(t) { clearTimeout(t); },
            requestAnimationFrame: () => 1,
            cancelAnimationFrame: () => {},
            Math, Number, String, Boolean, Array, Object, Promise, Error, parseFloat, isNaN, console
        });
        ctx.self = ctx;
        vm.runInContext(readPublic('js/demo-player.js'), ctx);

        const dp = window.demoPlayer || new window.DemoPlayer();
        dp.modalEl = modal;
        dp.videoEl = null;
        dp.bindChapterPills();

        dp.seek('not-a-number');
        assert.strictEqual(dp.currentTime, 0, 'seek("not-a-number") must clamp to 0');
        dp.seek('');
        assert.strictEqual(dp.currentTime, 0, 'seek("") must clamp to 0');
        dp.seek(NaN);
        assert.strictEqual(dp.currentTime, 0, 'seek(NaN) must clamp to 0');
        dp.seek(-5);
        assert.strictEqual(dp.currentTime, 0, 'seek(-5) must clamp to 0');
        dp.seek('12.5');
        assert.strictEqual(dp.currentTime, 12.5, 'seek("12.5") must seek to 12.5');

        dp.seek(40);
        pillBad.click();
        assert.strictEqual(dp.currentTime, 0, 'pill data-time="not-a-number" must clamp to 0');
        dp.seek(40);
        pillEmpty.click();
        assert.strictEqual(dp.currentTime, 0, 'pill data-time="" must clamp to 0');
        dp.seek(40);
        pillNeg.click();
        assert.strictEqual(dp.currentTime, 0, 'pill data-time="-5" must clamp to 0');
        pillValid.click();
        assert.strictEqual(dp.currentTime, 12.5, 'pill data-time="12.5" must seek to 12.5');

        for (const t of dpTimers) clearTimeout(t);
    });

    // 9. guide_rejects_javascript_scheme
    await asyncTest('guide_rejects_javascript_scheme', async () => {
        const guideSrc = readPublic('js/adventurer-guide.js');
        const { window, document, registerEl } = createDomSandbox({ origin: 'https://yasd3d.com' });
        const body = registerEl('guide-body', 'div');
        for (let i = 0; i < 8; i++) {
            const tab = registerEl(`guide-tab-${i}`, 'div');
            tab.classList.add('guide-tab-content');
            body.appendChild(tab);
        }
        registerEl('guide-modal-title-text', 'div');
        registerEl('guide-active-realm-chip', 'span');
        registerEl('btn-guide-play-realm', 'button');
        registerEl('guide-global-search', 'input');

        const ctx = vm.createContext({
            window,
            document,
            fetch: async () => ({
                ok: true,
                json: async () => ({ files: [{ name: '../../etc/passwd', type: 'pdf', label: 'Traversal' }] })
            }),
            URL, RegExp, Math, Number, String, Boolean, Array, Object, Promise, Error, encodeURIComponent, console
        });
        ctx.self = ctx;

        const wrappedSrc = guideSrc.replace(
            'root.AdventurerGuide = { REALM_SURVIVAL_GUIDES, render, runGlobalSearch };',
            'root.AdventurerGuide = { REALM_SURVIVAL_GUIDES, render, runGlobalSearch }; root.__guideValidators = { safeExternalUrl, safeHelpApiUrl };'
        );
        vm.runInContext(wrappedSrc, ctx);
        const guide = window.AdventurerGuide;
        const { safeExternalUrl, safeHelpApiUrl } = window.__guideValidators;

        for (const badExt of ['', '//evil.com', 'javascript:alert(1)', 'data:text/html,<svg onload=1>', 'vbscript:msgbox(1)']) {
            assert.strictEqual(safeExternalUrl(badExt), null, `safeExternalUrl must reject ${badExt}`);
        }
        for (const badHelp of [
            '',
            '//evil.com/api/help?file=a',
            'javascript:alert(1)',
            'data:text/html,<svg onload=1>',
            'vbscript:msgbox(1)',
            'https://evil.example/api/help?file=a',
            '/api/help/../../etc/passwd',
            '/api/help?file=.%2e%5csecret',
            '/api/help?file=%2e.secret',
            '/api/help/%252e%252e/x',
            '/api/help?file=foo\\bar'
        ]) {
            assert.strictEqual(safeHelpApiUrl(badHelp), null, `safeHelpApiUrl must reject ${badHelp}`);
        }

        const origRefs = guide.REALM_SURVIVAL_GUIDES.angband.refs.slice();
        try {
            guide.REALM_SURVIVAL_GUIDES.angband.refs = [
                { name: 'XSS1', url: 'javascript:alert(1)', desc: 'bad' },
                { name: 'XSS2', url: 'data:text/html,<svg onload=1>', desc: 'bad' },
                { name: 'XSS3', url: 'vbscript:msgbox(1)', desc: 'bad' }
            ];
            guide.render('angband', { REALM_DATA: { angband: { name: 'Angband', shortName: 'Angband' } } });
            await new Promise((r) => setTimeout(r, 15));

            const tab7 = document.getElementById('guide-tab-7');
            const anchors = tab7.querySelectorAll('a');
            for (const a of anchors) {
                const href = String(a.href || a.getAttribute('href') || '');
                assert.ok(!/^(javascript|data|vbscript):/i.test(href), `rendered anchor must never have unsafe href: ${href}`);
            }
            const rawLink = tab7.querySelector('#guide-helpfile-raw-link');
            assert.strictEqual(rawLink.hasAttribute('href'), false, 'path-traversal help file must not set href on rawLink');
            assert.strictEqual(rawLink.getAttribute('aria-disabled'), 'true');
            const viewer = tab7.querySelector('#guide-helpfile-viewer');
            assert.ok(viewer.textContent.includes('Blocked unsafe manual URL'), 'traversal PDF must display Blocked unsafe manual URL');

            // Verify non-PDF traversal also blocks fetch cleanly
            let traversalFetchCount = 0;
            ctx.fetch = async (url) => {
                const s = String(url);
                if (s.includes('file=')) { traversalFetchCount++; return { ok: true, json: async () => ({ content: 'LEAKED' }) }; }
                return { ok: true, json: async () => ({ files: [{ name: '.%2e%5csecret.txt', type: 'text', label: 'BadTxt' }] }) };
            };
            guide.render('angband', { REALM_DATA: { angband: { name: 'Angband', shortName: 'Angband' } } });
            await new Promise((r) => setTimeout(r, 15));
            assert.strictEqual(traversalFetchCount, 0, 'non-PDF traversal must never invoke fetch()');
            const viewer2 = document.getElementById('guide-tab-7').querySelector('#guide-helpfile-viewer');
            assert.ok(viewer2.textContent.includes('Blocked unsafe manual URL'), 'non-PDF traversal must show blocked notice');
        } finally {
            guide.REALM_SURVIVAL_GUIDES.angband.refs = origRefs;
        }
    });

    // 10. pub_pii_01_clean
    test('pub_pii_01_clean', () => {
        const wave1Files = [
            'index.html',
            'css/tokens.css',
            'js/web-primitives.js',
            'js/settings-modal.js',
            'js/audio.js',
            'js/audio-ambience.js',
            'js/audio-acoustics.js',
            'js/app.js',
            'js/input.js',
            'js/command-dispatcher.js',
            'js/dungeon3d-v2-pipeline.js',
            'js/dungeon3d.js',
            'js/adventurer-guide.js',
            'js/demo-player.js',
            'js/chronicle/chronicle-audio.js'
        ];
        const userPathRe = /(?:[A-Za-z]:\\Users\\|\/Users\/|\/home\/)/i;
        const domainTypoRe = /thunderbearstudios\.com/i;
        const extraTokens = String(process.env.PUB_PII_DENYLIST || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        const extraRe = extraTokens.length
            ? new RegExp('\\b(?:' + extraTokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'i')
            : null;

        for (const rel of wave1Files) {
            const content = readPublic(rel);
            assert.strictEqual(userPathRe.test(content), false, `PUB-PII-01 violation (local home path) in server/public/${rel}`);
            assert.strictEqual(domainTypoRe.test(content), false, `PUB-PII-01 violation (non-canonical domain typo) in server/public/${rel}`);
            if (extraRe) {
                assert.strictEqual(extraRe.test(content), false, `PUB-PII-01 denylist hit in server/public/${rel}`);
            }
        }
    });

    // 11. silq_quickbirth_prompt_change_releases_seq_guard
    test('silq_quickbirth_prompt_change_releases_seq_guard', () => {
        const appSrc = readPublic('js/app.js');
        const startIdx = appSrc.indexOf('function classifyQuickBirthPrompt(');
        const endIdx = appSrc.indexOf('const rerollHero = () => {');
        assert.ok(startIdx > 0 && endIdx > startIdx, 'must locate quickBirth helpers and stepQuickBirth in app.js');
        const quickBirthSlice = appSrc.slice(startIdx, endIdx);

        let mockNow = 1000000;
        const sentKeys = [];
        const network = { isLocal: true, currentChar: 'Adventurer', sendKey(k) { sentKeys.push(k); } };
        const MockDate = { now: () => mockNow };

        const sandbox = vm.createContext({
            Date: MockDate,
            Math, Number, String, Boolean, Array, Object, RegExp, parseInt, console,
            window: {},
            network,
            activeRealm: 'silq',
            wantBirthReview: false,
            quickBirthActive: true,
            quickBirthStep: 0,
            lastQuickBirthSig: '',
            quickBirthStallCount: 0,
            quickBirthArchetype: null,
            quickBirthPlanner: null,
            silqStatAllocated: false,
            silqSkillAllocated: false,
            silqNameSent: false,
            quickBirthNameSent: false,
            quickBirthStatsLowered: false,
            lastQuickBirthFrameSeq: -1,
            quickBirthIgnoreUntilSeq: 0,
            quickBirthIgnoreExpiresAt: 0,
            quickBirthIgnorePrompt: '',
            fcbRaceDone: false,
            fcbClassDone: false,
            fcbPersDone: false,
            rawTermText: (f) => (f && f.term && f.term.rows ? f.term.rows.map(r => r.g || '').join('\n') : ''),
            decodeHengbandText: (s) => s,
            finalizeHeroBirth: () => {},
            enterBirthReview: () => {},
            setLoadingCurtain: () => {},
            updateViewMode: () => {},
            formatDisplayHeroName: (s) => s
        });
        vm.runInContext(
            quickBirthSlice + '\nthis.__qb = { stepQuickBirth, classifyQuickBirthPrompt, armQuickBirthIgnore, state: () => ({ quickBirthIgnoreUntilSeq, quickBirthIgnoreExpiresAt, quickBirthIgnorePrompt }) };',
            sandbox
        );

        const { stepQuickBirth, classifyQuickBirthPrompt, armQuickBirthIgnore, state } = sandbox.__qb;

        // Verify prompt classifier tags
        assert.strictEqual(classifyQuickBirthPrompt('allocate points to stats'), 'silq-stats');
        assert.strictEqual(classifyQuickBirthPrompt('allocate points to skills'), 'silq-skills');
        assert.strictEqual(classifyQuickBirthPrompt('tab random name'), 'silq-name');
        assert.strictEqual(classifyQuickBirthPrompt('choose 2 or more'), 'fcb-personality');
        assert.strictEqual(classifyQuickBirthPrompt('enter name:'), 'enter-name');
        assert.strictEqual(classifyQuickBirthPrompt('accept character'), 'review');
        assert.strictEqual(classifyQuickBirthPrompt('press any key'), '');

        // Frame 1: silq-stats sends 12-key sequence and caps local bridge ignore wait <= 1100ms
        stepQuickBirth({ seq: 10, phase: 'setup', term: { rows: [{ g: 'Allocate points to stats\nPoints Left: 13' }], cursor: { x: 0, y: 0 } } });
        assert.strictEqual(sentKeys.length, 12, 'silq-stats must send 12 allocation keys');
        const st1 = state();
        assert.strictEqual(st1.quickBirthIgnoreUntilSeq, 22);
        assert.strictEqual(st1.quickBirthIgnorePrompt, 'silq-stats');
        assert.ok(st1.quickBirthIgnoreExpiresAt - mockNow <= 1100, `local bridge cap must keep expiresAt - now <= 1100ms (got ${st1.quickBirthIgnoreExpiresAt - mockNow})`);

        // Frame 2: staying on silq-stats with seq < 22 and now <= expiresAt suppresses duplicate sends
        sentKeys.length = 0;
        mockNow += 10;
        stepQuickBirth({ seq: 11, phase: 'setup', term: { rows: [{ g: 'Allocate points to stats\nPoints Left: 0' }], cursor: { x: 0, y: 0 } } });
        assert.strictEqual(sentKeys.length, 0, 'staying on silq-stats inside seq guard must suppress duplicate sends');

        // Frame 2b: transient partial/blank redraw frame (curPromptTag === '') must NOT prematurely release guard
        mockNow += 5;
        stepQuickBirth({ seq: 12, phase: 'setup', term: { rows: [{ g: '' }], cursor: { x: 0, y: 0 } } });
        assert.strictEqual(sentKeys.length, 0, 'transient blank frame must not prematurely release seq guard');

        // Frame 3: transitioning to silq-skills at seq=13 (< 22) and only +20ms elapsed immediately releases guard
        mockNow += 5;
        stepQuickBirth({ seq: 13, phase: 'setup', term: { rows: [{ g: 'Allocate points to skills\nPoints Left: 5000' }], cursor: { x: 0, y: 0 } } });
        assert.strictEqual(sentKeys.length, 12, 'prompt transition silq-stats -> silq-skills must release seq guard with 0ms delay');
        const st3 = state();
        assert.strictEqual(st3.quickBirthIgnorePrompt, 'silq-skills');
        assert.ok(st3.quickBirthIgnoreExpiresAt - mockNow <= 1100, 'local bridge cap must apply to silq-skills as well');

        // Verify remote (non-local) bridge keeps full minMs duration
        sandbox.network.isLocal = false;
        armQuickBirthIgnore(50, 12, 4500, 350, 'silq-stats');
        assert.strictEqual(state().quickBirthIgnoreExpiresAt - mockNow, 4500, 'remote bridge must preserve full 4500ms ignore window');
    });

    allFinished = true;
    console.log(`\nAll tests passed! (${passedTests}/${totalTests})`);
}

let allFinished = false;
process.on('exit', (code) => {
    if (!allFinished && code === 0) {
        console.error('FATAL: Test runner exited before all tests completed!');
        process.exitCode = 1;
    }
});

runAll().catch((err) => {
    console.error('Test run failed:', err && err.message ? err.message : err);
    process.exit(1);
});
