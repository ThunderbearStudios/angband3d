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
        blur() { this._focused = false; this._blurCount = (this._blurCount || 0) + 1; },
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
                    if (p.startsWith('[') && p.endsWith(']')) {
                        const inner = p.slice(1, -1);
                        const eqIdx = inner.indexOf('=');
                        if (eqIdx > 0) {
                            const attrName = inner.slice(0, eqIdx).trim();
                            const attrVal = inner.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
                            if (cur.getAttribute && cur.getAttribute(attrName) === attrVal) return cur;
                        } else if (cur.hasAttribute && cur.hasAttribute(inner)) {
                            return cur;
                        }
                    }
                    if (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(p) && cur.tagName === p.toUpperCase()) return cur;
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
        removeEventListener(type, fn) {
            const arr = this._listeners[type];
            if (!arr) return;
            const i = arr.indexOf(fn);
            if (i >= 0) arr.splice(i, 1);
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
        assert.ok(elapsed < 1000, `awaitTasksWithTimeout must resolve promptly (<1000ms), took ${elapsed}ms`);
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

    // 12. [YASD-H1] Real InputController VM behavioral tests for Guide key isolation, Enter on links/buttons, Escape input clear vs blur
    test('yasd_h1_guide_input_isolation', () => {
        const { window, document, storage, registerEl } = createDomSandbox();
        const guideModal = registerEl('guide-modal', 'div');
        const guideBody = registerEl('guide-body', 'div');
        const guideInput = createMockElement('input', 'guide-global-search');
        const guideLink = createMockElement('a', 'guide-test-link');
        const guideBtn = createMockElement('button', 'guide-test-btn');
        guideModal.appendChild(guideBody);
        guideModal.appendChild(guideInput);
        guideModal.appendChild(guideLink);
        guideModal.appendChild(guideBtn);

        let guideOpen = true;
        let hideGuideCalls = 0;
        const sentKeys = [];
        let worldKeyCalls = 0;

        class MockEvent {
            constructor(type, init = {}) {
                this.type = type;
                this.bubbles = Boolean(init.bubbles);
            }
        }

        const network = { sendKey(k) { sentKeys.push(k); } };
        window.__app = {
            isGuideOpen: () => guideOpen,
            hideGuide: () => { hideGuideCalls++; guideOpen = false; },
            getAppState: () => 'game',
            getActiveRealm: () => 'angband',
            getLastFrame: () => ({ seq: 1, phase: 'play', realm: 'angband', player: { hp: 50, hp_max: 50, x: 5, y: 5 }, ui: { awaiting_command: true, overlay: 0 } }),
            switchGuideTab: () => {},
            cycleGuideTab: () => {},
            network
        };

        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            Event: MockEvent,
            navigator: window.navigator,
            Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, Error, parseInt, console,
            setTimeout, clearTimeout
        });
        ctx.self = ctx;
        ctx.globalThis = ctx;
        const InputController = vm.runInContext(readPublic('js/input.js') + '\n;InputController;', ctx);

        const ctrl = new InputController(network, { turn: () => {}, syncCompass: () => {} }, null, null, () => {});
        ctrl.handleWorldKey = () => { worldKeyCalls++; };

        const makeKeyEvt = (key, target = document.body) => {
            let prevented = false;
            return {
                key,
                code: key === ' ' ? 'Space' : `Key${String(key).toUpperCase()}`,
                target,
                shiftKey: false,
                ctrlKey: false,
                altKey: false,
                metaKey: false,
                preventDefault() { prevented = true; },
                stopPropagation() {},
                stopImmediatePropagation() {},
                get defaultPrevented() { return prevented; }
            };
        };

        // (a) When Guide is open, movement/action keys must never leak to handleWorldKey or network.sendKey
        for (const k of ['w', 'a', 's', 'd', 'h', 'j', 'k', 'l', ' ']) {
            window.dispatchEvent(Object.assign(makeKeyEvt(k, guideBody), { type: 'keydown' }));
        }
        assert.strictEqual(worldKeyCalls, 0, 'Guide open must block handleWorldKey for wasd/hjkl/space');
        assert.strictEqual(sentKeys.length, 0, 'Guide open must emit 0 network.sendKey calls');

        // (b) Pressing Enter on focused <a> or <button> inside Guide must NOT call hideGuide()
        window.dispatchEvent(Object.assign(makeKeyEvt('Enter', guideLink), { type: 'keydown' }));
        window.dispatchEvent(Object.assign(makeKeyEvt('Enter', guideBtn), { type: 'keydown' }));
        assert.strictEqual(hideGuideCalls, 0, 'Enter on focused <a> or <button> inside Guide must NOT dismiss Guide');

        // (c) Pressing Escape on non-empty <input> inside #guide-modal clears .value + fires input event without blurring; second Escape blurs
        let inputEvents = 0;
        guideInput.addEventListener('input', () => { inputEvents++; });
        guideInput.value = 'morgoth';
        guideInput._blurCount = 0;

        window.dispatchEvent(Object.assign(makeKeyEvt('Escape', guideInput), { type: 'keydown' }));
        assert.strictEqual(guideInput.value, '', 'First Escape on non-empty Guide input must clear .value');
        assert.strictEqual(inputEvents, 1, 'First Escape clearing Guide input must dispatch an input event');
        assert.strictEqual(guideInput._blurCount, 0, 'First Escape clearing non-empty Guide input must NOT blur it');

        window.dispatchEvent(Object.assign(makeKeyEvt('Escape', guideInput), { type: 'keydown' }));
        assert.strictEqual(guideInput._blurCount, 1, 'Second Escape on empty Guide input must blur it');
        assert.strictEqual(hideGuideCalls, 0, 'Input Escape sequence must not close Guide');
    });

    // 13. [YASD-H2] + [YASD-W3-H1] Escape dismissal of #quick-volume-popover & #btn-sanctum-audio-config across all audio registries
    test('yasd_h2_w3_h1_popover_escape_and_sanctum_audio', () => {
        const { window, document, storage, registerEl } = createDomSandbox({ innerWidth: 1280, innerHeight: 720 });
        const qvp = registerEl('quick-volume-popover', 'div');
        qvp.classList.add(':popover-open');
        qvp.classList.add('is-open');
        let hidePopoverCalls = 0;
        qvp.hidePopover = () => {
            hidePopoverCalls++;
            qvp.classList.remove(':popover-open', 'is-open');
        };
        let showPopoverCalls = 0;
        qvp.showPopover = () => {
            showPopoverCalls++;
            qvp.classList.add(':popover-open');
        };

        const triggerIds = [
            'btn-sound-config',
            'btn-global-audio-config',
            'btn-term-audio-config',
            'btn-menu-audio-settings',
            'btn-sanctum-audio-config',
            'btn-top-music'
        ];
        const triggers = triggerIds.map((id) => {
            const btn = registerEl(id, 'button');
            btn.classList.add('active');
            btn.setAttribute('aria-expanded', 'true');
            btn._rect = { top: 20, bottom: 52, left: 900, right: 940, width: 40, height: 32 };
            return btn;
        });

        window.__app = {
            getAppState: () => 'game',
            getActiveRealm: () => 'angband',
            network: { sendKey() {} }
        };

        const inputCtx = vm.createContext({
            window,
            document,
            localStorage: storage,
            navigator: window.navigator,
            Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, Error, parseInt, console,
            setTimeout, clearTimeout
        });
        inputCtx.self = inputCtx;
        inputCtx.globalThis = inputCtx;
        const InputController = vm.runInContext(readPublic('js/input.js') + '\n;InputController;', inputCtx);
        new InputController(window.__app.network, null, null, null, () => {});

        // (a) Escape dismisses open #quick-volume-popover and resets aria-expanded="false" on all 6 triggers
        window.dispatchEvent({
            type: 'keydown',
            key: 'Escape',
            target: document.body,
            preventDefault() {},
            stopPropagation() {}
        });
        assert.strictEqual(hidePopoverCalls, 1, 'Escape must call qvp.hidePopover()');
        assert.strictEqual(qvp.classList.contains('hidden'), true, 'Escape must add .hidden to #quick-volume-popover');
        for (const btn of triggers) {
            assert.strictEqual(btn.getAttribute('aria-expanded'), 'false', `${btn.id} must have aria-expanded="false" after Escape`);
        }

        // (b) Execute web-primitives.js in VM and verify #btn-sanctum-audio-config is in AUDIO_TRIGGER_IDS / AUDIO_TRIGGER_ANCHORS
        class MockHTMLElement {}
        const wpCtx = vm.createContext({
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
        wpCtx.self = wpCtx;
        const wpApi = vm.runInContext(readPublic('js/web-primitives.js') + '; YasdWebPrimitives;', wpCtx);
        assert.strictEqual(wpApi.AUDIO_TRIGGER_ANCHORS['btn-sanctum-audio-config'], '--yasd-audio-sanctum');
        wpApi.openPopover(qvp, triggers[4]); // btn-sanctum-audio-config
        assert.strictEqual(triggers[4].getAttribute('aria-expanded'), 'true', 'openPopover with btn-sanctum-audio-config must set aria-expanded="true"');
        assert.strictEqual(triggers[5].getAttribute('aria-expanded'), 'false', 'openPopover must sync sibling btn-top-music to aria-expanded="false"');
        wpApi.openPopover(qvp, triggers[5]); // btn-top-music
        assert.strictEqual(triggers[5].getAttribute('aria-expanded'), 'true');
        assert.strictEqual(triggers[4].getAttribute('aria-expanded'), 'false');

        // Verify app.js AUDIO_CFG_BTN_IDS + all 3 outside-dismiss .closest(...) selectors in VM & source
        const appSrc = readPublic('js/app.js');
        const cfgStart = appSrc.indexOf('let popoverDismissTimer = null;');
        const cfgEnd = appSrc.indexOf('const btnTermMute = document.getElementById(', cfgStart);
        assert.ok(cfgStart > 0 && cfgEnd > cfgStart, 'must locate AUDIO_CFG_BTN_IDS & popover lifecycle slice in app.js');

        const dismissStart = appSrc.indexOf("const quickVolPop = document.getElementById('quick-volume-popover');");
        const dismissEnd = appSrc.indexOf('// Pause Menu Mute Button', dismissStart);
        assert.ok(dismissStart > 0 && dismissEnd > dismissStart, 'must locate outside-dismiss slice in app.js');

        const closestMatches = [...appSrc.slice(dismissStart, dismissEnd).matchAll(/e\.target\.closest\((['"`])([^'"`]*#quick-volume-popover[^'"`]*)\1\)/g)];
        assert.strictEqual(closestMatches.length, 3, 'app.js must have all 3 outside-dismiss .closest(...) selectors');
        for (const cm of closestMatches) {
            assert.ok(cm[2].includes('#btn-sanctum-audio-config'), `outside-dismiss selector missing #btn-sanctum-audio-config: ${cm[2]}`);
        }

        const appSlice = appSrc.slice(cfgStart, cfgEnd) + '\n' + appSrc.slice(dismissStart, dismissEnd);
        const appCtx = vm.createContext({
            window,
            document,
            localStorage: storage,
            HTMLButtonElement: function () {},
            audio: { unlock() {}, isMuted: () => false, setMute() {}, toggleMute: () => false, setMasterVolume() {}, setMusicVolume() {}, setSfxVolume() {}, setReverbLevel() {} },
            bindFastTap(el, fn) { el.addEventListener('click', fn); },
            syncAudioUI() {},
            setTimeout, clearTimeout,
            Math, Number, String, Boolean, Array, Object, parseInt, console
        });
        appCtx.self = appCtx;
        vm.runInContext(appSlice + '\nthis.__audioCfg = { AUDIO_CFG_BTN_IDS, showQuickVolumePopover, hideQuickVolumePopover };', appCtx);
        assert.ok(appCtx.__audioCfg.AUDIO_CFG_BTN_IDS.includes('btn-sanctum-audio-config'), 'AUDIO_CFG_BTN_IDS must include btn-sanctum-audio-config');

        // Open popover, verify clicking/tapping #btn-sanctum-audio-config is excluded by all 3 outside-dismiss handlers
        const sanctumBtn = document.getElementById('btn-sanctum-audio-config');
        const outsideEl = registerEl('outside-canvas', 'div');
        appCtx.__audioCfg.showQuickVolumePopover(sanctumBtn);
        assert.strictEqual(qvp.classList.contains('hidden'), false);
        document.dispatchEvent({ type: 'pointerdown', target: sanctumBtn });
        assert.strictEqual(qvp.classList.contains('hidden'), false, 'pointerdown on #btn-sanctum-audio-config must NOT trigger outside-dismiss');
        window.dispatchEvent({ type: 'click', target: sanctumBtn });
        assert.strictEqual(qvp.classList.contains('hidden'), false, 'click on #btn-sanctum-audio-config must NOT trigger outside-dismiss');
        window.dispatchEvent({ type: 'touchstart', target: sanctumBtn });
        assert.strictEqual(qvp.classList.contains('hidden'), false, 'touchstart on #btn-sanctum-audio-config must NOT trigger outside-dismiss');

        window.dispatchEvent({ type: 'click', target: outsideEl });
        assert.strictEqual(qvp.classList.contains('hidden'), true, 'click outside must dismiss #quick-volume-popover');

        // Verify programmatic terminal open/close in updateViewMode dismisses #quick-volume-popover on state transition
        const uvmElseIdx = appSrc.indexOf("terminalContainer.classList.add('hidden');", appSrc.indexOf('if (needsTerm && !sanctumMerchantOwnsStore)'));
        assert.ok(uvmElseIdx > 0, 'must locate updateViewMode programmatic terminal close');
        const uvmElseSlice = appSrc.slice(Math.max(0, uvmElseIdx - 220), uvmElseIdx + 120);
        assert.ok(uvmElseSlice.includes('hideQuickVolumePopover()'), 'programmatic terminal close must call hideQuickVolumePopover()');
    });

    // 14. [YASD-H3] AudioAcoustics suspended IR swap, active _irSwapTimer guard, and mkLoop mid-throw cleanup
    test('yasd_h3_acoustics_suspended_ir_and_prox_cleanup', () => {
        const { window, document, storage } = createDomSandbox();
        const mockCtx = createMockAudioCtx();
        const scheduledTimers = [];
        const clearedTimers = [];

        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            Audio: createMockAudioClass([]),
            AudioContext: function () { return mockCtx; },
            AbortController,
            URLSearchParams,
            performance: { now: () => 1000 },
            setInterval: () => 1,
            clearInterval: () => {},
            setTimeout(fn, ms) {
                const handle = { fn, ms, cleared: false };
                scheduledTimers.push(handle);
                return handle;
            },
            clearTimeout(h) {
                if (h) h.cleared = true;
                clearedTimers.push(h);
            },
            Math, Number, String, Boolean, Array, Object, Promise, Map, Set, Proxy, Reflect, Date, Error,
            parseFloat, parseInt, isNaN, encodeURI, console
        });
        ctx.window.AudioContext = ctx.AudioContext;
        ctx.self = ctx;

        vm.runInContext(readPublic('js/audio.js'), ctx);
        vm.runInContext(readPublic('js/audio-acoustics.js'), ctx);

        const se = new window.SoundEngine();
        se.init();
        se.unlocked = true;
        se.enabled = true;

        const makeMap = (depth, tileGlyph = '.') => ({
            depth,
            width: 11,
            height: 11,
            rows: Array.from({ length: 11 }, () => ({ g: tileGlyph.repeat(11) }))
        });

        // (a) Suspended AudioContext -> immediate IR swap, ZERO setTimeout reschedule loops
        mockCtx.state = 'suspended';
        mockCtx.currentTime = 10.0;
        const prevTimerCount = scheduledTimers.length;
        ctx.AudioAcoustics.syncFromFrame(se, {
            realm: 'angband',
            player: { x: 5, y: 5, depth: 0 },
            map: makeMap(0)
        });
        assert.strictEqual(scheduledTimers.length - prevTimerCount, 0, 'Suspended AudioContext must schedule 0 setTimeout IR-swap loops');
        assert.ok(se.reverbConvolver.buffer, 'Suspended AudioContext must still swap IR buffer immediately');
        assert.strictEqual(se._activeAcousticRoom, 'cavern');

        // (b) Running AudioContext mid-swap (_irSwapTimer active) -> reapplyReverbLevel & setReverbLevel must NOT ramp wet gain prematurely
        mockCtx.state = 'running';
        ctx.AudioAcoustics.syncFromFrame(se, {
            realm: 'angband',
            player: { x: 5, y: 5, depth: 1 },
            map: makeMap(1, '#')
        });
        assert.ok(se._irSwapTimer, 'Running AudioContext room change must arm _irSwapTimer');
        const callsAfterDuck = se.reverbWetGain.gain.calls.length;
        const valDuringDuck = se.reverbWetGain.gain.value;
        assert.ok(valDuringDuck <= 0.001, `Wet gain during IR duck must stay near 0 (got ${valDuringDuck})`);

        ctx.AudioAcoustics.reapplyReverbLevel(se);
        se.setReverbLevel(0.8);
        assert.strictEqual(se.reverbWetGain.gain.calls.length, callsAfterDuck, 'reapplyReverbLevel & setReverbLevel must NOT schedule gain ramps while _irSwapTimer is active');
        assert.ok(se.reverbWetGain.gain.value <= 0.001, 'reverbWetGain.gain.value must NOT jump prematurely during _irSwapTimer');

        // Complete the swap cleanly
        mockCtx.currentTime = 10.05;
        se._irSwapTimer.fn();
        assert.strictEqual(se._irSwapTimer, null, 'finishSwap must clear _irSwapTimer');
        assert.ok(se.reverbWetGain.gain.value > 0.05, 'Wet gain must restore cleanly once IR swap finishes');

        // (c) syncProximityLoops cleans up/disconnects partially created nodes if mkLoop throws mid-way
        se._proxLoops = null;
        const origCreateBufSrc = mockCtx.createBufferSource.bind(mockCtx);
        const origCreateBiquad = mockCtx.createBiquadFilter.bind(mockCtx);
        const origCreateGain = mockCtx.createGain.bind(mockCtx);
        const partialNodes = { srcs: [], filters: [], gains: [] };
        let srcCall = 0;
        mockCtx.createBufferSource = () => {
            srcCall++;
            if (srcCall === 2) throw new Error('Simulated AudioNode creation failure');
            const s = origCreateBufSrc();
            partialNodes.srcs.push(s);
            return s;
        };
        mockCtx.createBiquadFilter = () => {
            const f = origCreateBiquad();
            partialNodes.filters.push(f);
            return f;
        };
        mockCtx.createGain = () => {
            const g = origCreateGain();
            partialNodes.gains.push(g);
            return g;
        };

        ctx.AudioAcoustics.syncProximityLoops(se, { waterDist: 2.0, lavaDist: 2.0, forgeDist: 99 });
        assert.strictEqual(se._proxLoops, null, 'Mid-way mkLoop failure must reset _proxLoops to null');
        assert.strictEqual(partialNodes.srcs.length, 1);
        assert.strictEqual(partialNodes.srcs[0].stopCalls.length, 1, 'Partially created BufferSource must be stopped');
        assert.strictEqual(partialNodes.srcs[0].disconnected, true, 'Partially created BufferSource must be disconnected');
        assert.strictEqual(partialNodes.filters[0].disconnected, true, 'Partially created BiquadFilter must be disconnected');
        assert.strictEqual(partialNodes.gains[0].disconnected, true, 'Partially created GainNode must be disconnected');
    });

    // 15. [YASD-H4] + Sweep 5 + [YASD-M4] ChronicleAudio resume(), rejected ctx.resume(), and ~15ms / Firefox-fallback _disconnectPhysicalSources()
    await asyncTest('yasd_h4_chronicle_audio_resume_and_disconnect', async () => {
        const { window, document, storage } = createDomSandbox();
        const mockCtx = createMockAudioCtx();

        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            Audio: createMockAudioClass([]),
            AudioContext: function () { return mockCtx; },
            AbortController,
            URLSearchParams,
            performance: { now: () => 1000 },
            setInterval: () => 1,
            clearInterval: () => {},
            setTimeout, clearTimeout,
            Math, Number, String, Boolean, Array, Object, Promise, Map, Set, Proxy, Reflect, Date, Error,
            parseFloat, parseInt, isNaN, encodeURI, console
        });
        ctx.window.AudioContext = ctx.AudioContext;
        ctx.self = ctx;

        vm.runInContext(readPublic('js/chronicle/chronicle-audio.js'), ctx);

        // (a) resume() when remaining <= 0.05 clears isSpeaking, _activeAudioBuffer, and calls duckGameAudio(false)
        const ca = new window.ChronicleAudioRouter();
        const duckCalls = [];
        ca.duckGameAudio = (flag) => duckCalls.push(flag);
        ca.ctx = mockCtx;
        ca.currentSource = null;
        ca._activeAudioBuffer = { duration: 2.0 };
        ca._pauseOffset = 1.97; // remaining = 0.03 <= 0.05
        ca.isSpeaking = true;
        let resolveVal = null;
        ca.activePlaybackResolve = (v) => { resolveVal = v; };

        await ca.resume();
        assert.strictEqual(ca.isSpeaking, false, 'resume() with remaining <= 0.05 must set isSpeaking = false');
        assert.strictEqual(ca._activeAudioBuffer, null, 'resume() with remaining <= 0.05 must clear _activeAudioBuffer');
        assert.ok(duckCalls.includes(false), 'resume() with remaining <= 0.05 must call duckGameAudio(false)');
        assert.strictEqual(resolveVal && resolveVal.finished, true, 'resume() with remaining <= 0.05 must resolve activePlaybackResolve with finished=true');

        // (b) When ctx.resume() rejects (autoplay block), playNeuralAudio resolves cleanly, clears isSpeaking, and calls duckGameAudio(false)
        const blockedCtx = createMockAudioCtx();
        blockedCtx.state = 'suspended';
        blockedCtx.resume = () => Promise.reject(new Error('NotAllowedError'));
        const caBlocked = new window.ChronicleAudioRouter();
        const blockedDuckCalls = [];
        caBlocked.duckGameAudio = (flag) => blockedDuckCalls.push(flag);
        caBlocked.enabled = true;
        caBlocked.ctx = blockedCtx;
        caBlocked.voiceMasterGain = blockedCtx.createGain();
        caBlocked.ensureAudioGraph = () => {};
        const key = caBlocked.getAudioCacheKey('Autoplay test', 'narrator', '', {});
        caBlocked._setAudioBufferCache(key, blockedCtx.createBuffer(1, 100, 44100));

        const playRes = await caBlocked.playNeuralAudio('Autoplay test', 'narrator');
        assert.strictEqual(playRes.aborted, true, 'Rejected ctx.resume() must resolve cleanly with aborted=true');
        assert.strictEqual(playRes.suspended, true, 'Rejected ctx.resume() must report suspended=true');
        assert.strictEqual(caBlocked.isSpeaking, false, 'Rejected ctx.resume() must clear isSpeaking = false');
        assert.ok(blockedDuckCalls.includes(false), 'Rejected ctx.resume() must call duckGameAudio(false)');

        // (c) _disconnectPhysicalSources() ramps over ~15ms when running, and falls back when cancelAndHoldAtTime is absent
        const caDisc = new window.ChronicleAudioRouter();
        caDisc.ctx = mockCtx;
        mockCtx.state = 'running';
        mockCtx.currentTime = 12.0;

        const src1 = mockCtx.createBufferSource();
        const gain1 = mockCtx.createGain();
        caDisc.currentSource = src1;
        caDisc.currentSourceGain = gain1;
        caDisc._disconnectPhysicalSources();

        const ramp1 = gain1.gain.calls.find(c => c[0] === 'linearRampToValueAtTime');
        assert.ok(ramp1, '_disconnectPhysicalSources must ramp gain instead of hard 0ms stop');
        assert.ok(Math.abs(ramp1[2] - 12.015) < 1e-6, `Gain ramp end must be now + 0.015s (got ${ramp1[2]})`);
        assert.strictEqual(src1.stopCalls.length, 1);
        assert.ok(Math.abs(src1.stopCalls[0] - 12.02) < 1e-6, `Source stop must be scheduled at now + 0.02s (got ${src1.stopCalls[0]})`);
        src1.onended();
        assert.strictEqual(src1.disconnected, true);
        assert.strictEqual(gain1.disconnected, true);

        // Firefox fallback (no cancelAndHoldAtTime)
        const src2 = mockCtx.createBufferSource();
        const gain2 = mockCtx.createGain();
        delete gain2.gain.cancelAndHoldAtTime;
        caDisc.currentSource = src2;
        caDisc.currentSourceGain = gain2;
        caDisc._disconnectPhysicalSources();
        assert.ok(gain2.gain.calls.some(c => c[0] === 'cancelScheduledValues'), 'Firefox fallback must use cancelScheduledValues');
        assert.ok(gain2.gain.calls.some(c => c[0] === 'linearRampToValueAtTime' && Math.abs(c[2] - 12.015) < 1e-6), 'Firefox fallback must still perform 15ms ramp');
        src2.onended();
    });

    // 16. [YASD-H5] AudioAmbience immediate stop + disconnect when ctx transitions to suspended
    test('yasd_h5_ambience_suspended_disconnect', () => {
        const { window, document, storage } = createDomSandbox();
        const mockCtx = createMockAudioCtx();
        const createdNodes = [];
        const origCreateSrc = mockCtx.createBufferSource.bind(mockCtx);
        const origCreateFlt = mockCtx.createBiquadFilter.bind(mockCtx);
        const origCreateGain = mockCtx.createGain.bind(mockCtx);
        mockCtx.createBufferSource = () => { const n = origCreateSrc(); createdNodes.push(n); return n; };
        mockCtx.createBiquadFilter = () => { const n = origCreateFlt(); createdNodes.push(n); return n; };
        mockCtx.createGain = () => { const n = origCreateGain(); createdNodes.push(n); return n; };

        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            setTimeout, clearTimeout,
            Math, Number, String, Boolean, Array, Object, Error, console
        });
        ctx.self = ctx;
        vm.runInContext(readPublic('js/audio-ambience.js'), ctx);

        const sound = { ctx: mockCtx, enabled: true, sfxVolume: 0.8, masterGain: mockCtx.createGain() };
        mockCtx.state = 'running';
        mockCtx.currentTime = 20.0;
        ctx.AudioAmbience.sync(sound, 'angband', 5);

        const src = createdNodes.find(n => n.kind === 'bufferSource');
        const flt = createdNodes.find(n => n.kind === 'filter');
        const gain = createdNodes.filter(n => n.kind === 'gain').pop();
        assert.ok(src && flt && gain, 'AudioAmbience must create source, filter, and gain nodes');

        // Transition ctx to suspended and call sync() -> must stop immediately (no now + 0.135) and disconnect all 3 nodes
        mockCtx.state = 'suspended';
        ctx.AudioAmbience.sync(sound, 'angband', 5);
        assert.ok(src.stopCalls.length >= 1, 'Suspended AudioAmbience sync must call oldSrc.stop()');
        assert.strictEqual(src.stopCalls[0], undefined, 'Suspended AudioAmbience stop() must be immediate (no frozen-clock future timestamp)');
        assert.strictEqual(src.disconnected, true, 'Suspended AudioAmbience must immediately disconnect source');
        assert.strictEqual(flt.disconnected, true, 'Suspended AudioAmbience must immediately disconnect filter');
        assert.strictEqual(gain.disconnected, true, 'Suspended AudioAmbience must immediately disconnect gain');
    });

    // 17. [YASD-M4] SoundEngine crossfade: _abortCrossfade removes loadedmetadata listener & standby.play() rejection sets _themeActuallyPlaying=false
    await asyncTest('yasd_m4_audio_crossfade_cleanup_and_reject', async () => {
        const { window, document, storage } = createDomSandbox();
        const mockCtx = createMockAudioCtx();
        const createdAudios = [];
        const MockAudio = createMockAudioClass(createdAudios);
        const intervals = [];
        let mockNow = 1000;

        class MockAudioDirector {
            saveExplorationPlayhead() {}
            consumeSavedPlayhead() { return 15.0; }
        }

        const ctx = vm.createContext({
            window,
            document,
            localStorage: storage,
            Audio: MockAudio,
            AudioContext: function () { return mockCtx; },
            AudioDirector: MockAudioDirector,
            AbortController,
            URLSearchParams,
            performance: { now: () => mockNow },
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
            const se = new window.SoundEngine();

            // (a) _abortCrossfade removes standby loadedmetadata listener
            se.playMusicTrack('yasd_theme', true);
            const deckA = se._activeThemeDeck;
            const deckB = se._standbyThemeDeck;
            deckA.paused = false;
            deckA.currentTime = 10.0;
            se._themeActuallyPlaying = true;

            se.playMusicTrack('town_cloudancer', true);
            assert.strictEqual((deckB._listeners.loadedmetadata || []).length, 1, 'Crossfade with resumeAt>0 must attach 1 loadedmetadata listener on standby');
            se._abortCrossfade(false);
            assert.strictEqual((deckB._listeners.loadedmetadata || []).length, 0, '_abortCrossfade() must remove standby loadedmetadata listener');

            // (b) When standby.play() rejects during crossfade, _themeActuallyPlaying must be false when crossfade finishes
            deckA.paused = false;
            deckA.currentTime = 10.0;
            se._themeActuallyPlaying = true;
            deckB.play = () => {
                deckB.paused = true;
                return Promise.reject(new Error('NotAllowedError'));
            };
            se.playMusicTrack('town_cloudancer', true);
            await Promise.resolve();
            await Promise.resolve();

            const xfTimer = intervals.filter(iv => !iv.cleared && iv.ms === 50).pop();
            assert.ok(xfTimer, 'Crossfade must register 50ms interval');
            mockNow += 2000;
            xfTimer.fn();
            assert.strictEqual(se._themeCrossfading, false, 'Crossfade must finish after 1.8s');
            assert.strictEqual(se._themeActuallyPlaying, false, '_themeActuallyPlaying must be false when standby.play() rejected');
        } finally {
            for (const iv of intervals) iv.cleared = true;
        }
    });

    // 18. [YASD-M2] DemoPlayer mousedown/touchstart scrub fallback (PointerEvent undefined) & deduplicated timecodeEl writes
    test('yasd_m2_demo_player_fallback_and_timecode', () => {
        const { window, document, registerEl } = createDomSandbox();
        registerEl('demo-modal', 'div');
        const videoEl = registerEl('demo-video-player', 'video');
        videoEl.duration = 60;
        videoEl.currentTime = 0;
        videoEl.paused = true;
        videoEl.play = () => Promise.resolve();
        videoEl.pause = () => {};
        const track = registerEl('demo-scrubber-track', 'div');
        track._rect = { left: 0, top: 0, right: 200, width: 200, height: 10 };
        registerEl('demo-scrubber-progress', 'div');
        registerEl('demo-scrubber-handle', 'div');
        const timecodeEl = registerEl('demo-timecode', 'span');
        let timecodeWrites = 0;
        let _tcText = '';
        Object.defineProperty(timecodeEl, 'textContent', {
            configurable: true,
            get() { return _tcText; },
            set(v) { timecodeWrites++; _tcText = String(v == null ? '' : v); }
        });

        const dpTimers = [];
        const ctx = vm.createContext({
            window,
            document,
            URLSearchParams,
            PointerEvent: undefined,
            performance: { now: () => 5000 },
            setTimeout(fn, ms) { const t = setTimeout(fn, ms); if (t.unref) t.unref(); dpTimers.push(t); return t; },
            clearTimeout(t) { clearTimeout(t); },
            requestAnimationFrame: () => 1,
            cancelAnimationFrame: () => {},
            Math, Number, String, Boolean, Array, Object, Promise, Error, parseFloat, isNaN, console
        });
        ctx.self = ctx;
        try {
            vm.runInContext(readPublic('js/demo-player.js'), ctx);
            const dp = window.demoPlayer || new window.DemoPlayer();
            dp.duration = 60;
            dp.init();

            // (a) mousedown -> mouseup and touchstart -> touchend without PointerEvent must not throw ReferenceError
            track.dispatchEvent({ type: 'mousedown', button: 0, clientX: 50, preventDefault() {}, stopPropagation() {} });
            assert.strictEqual(dp.isScrubbing, true);
            window.dispatchEvent({ type: 'mouseup', clientX: 100 });
            assert.strictEqual(dp.isScrubbing, false);
            assert.strictEqual(dp.currentTime, 30, 'mouseup scrub at 100/200 of 60s must seek to 30s');

            track.dispatchEvent({ type: 'touchstart', touches: [{ clientX: 40 }], preventDefault() {}, stopPropagation() {} });
            assert.strictEqual(dp.isScrubbing, true);
            track.dispatchEvent({ type: 'touchend', changedTouches: [{ clientX: 150 }], preventDefault() {}, stopPropagation() {} });
            assert.strictEqual(dp.isScrubbing, false);
            assert.strictEqual(dp.currentTime, 45, 'touchend scrub at 150/200 of 60s must seek to 45s');

            // (b) Identical timecode update must NOT redundantly write timecodeEl.textContent
            timecodeWrites = 0;
            dp._lastTimecodeText = null;
            dp.currentTime = 5;
            dp.updateUI();
            assert.strictEqual(timecodeWrites, 1, 'First updateUI() must write timecodeEl.textContent once');
            dp.updateUI();
            assert.strictEqual(timecodeWrites, 1, 'Repeated updateUI() with identical timestamp must NOT rewrite timecodeEl.textContent');
            dp.currentTime = 6;
            dp.updateUI();
            assert.strictEqual(timecodeWrites, 2, 'Changed timestamp must update timecodeEl.textContent');
        } finally {
            for (const t of dpTimers) clearTimeout(t);
        }
    });

    // 19. [YASD-L1..L2] Zero forbidden emojis in run-mode UI / SW toast & openExternalUrl protocol allowlist
    test('yasd_l1_l2_no_emoji_and_open_external_url', () => {
        const forbiddenEmojiRe = /[🏃🚶✨]/u;
        const { window, document, storage, registerEl } = createDomSandbox({ origin: 'https://yasd3d.com' });
        const dpadBtn = registerEl('dpad-run-toggle', 'button');
        const actionBtn = registerEl('btn-run-toggle', 'button');
        actionBtn.innerHTML = '';

        // (a1) Execute InputController run-mode UI updates in VM and verify 0 forbidden emojis
        const inputCtx = vm.createContext({
            window,
            document,
            localStorage: storage,
            navigator: window.navigator,
            Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, Error, parseInt, console,
            setTimeout, clearTimeout
        });
        inputCtx.self = inputCtx;
        inputCtx.globalThis = inputCtx;
        const InputController = vm.runInContext(readPublic('js/input.js') + '\n;InputController;', inputCtx);
        const toasts = [];
        window.__app = { showRealmToast: (m) => toasts.push(m) };
        const ctrl = new InputController({ sendKey() {} }, null, null, null, () => {});
        ctrl.toggleDpadRunMode();
        ctrl.toggleDpadRunMode();
        for (const str of [dpadBtn.textContent, dpadBtn.title, actionBtn.innerHTML, actionBtn.title, ...toasts]) {
            assert.strictEqual(forbiddenEmojiRe.test(String(str || '')), false, `Run-mode UI string must not contain forbidden emoji: ${str}`);
        }

        // (a2) Execute app.js showUpdateToast in VM and verify 0 forbidden emojis
        const appSrc = readPublic('js/app.js');
        const toastStart = appSrc.indexOf('function showUpdateToast() {');
        const toastEnd = appSrc.indexOf('// Register PWA Service Worker', toastStart);
        assert.ok(toastStart > 0 && toastEnd > toastStart, 'must locate showUpdateToast in app.js');
        const toastCtx = vm.createContext({ window, document, console });
        toastCtx.self = toastCtx;
        vm.runInContext(appSrc.slice(toastStart, toastEnd) + '\nthis.__showUpdateToast = showUpdateToast;', toastCtx);
        toastCtx.__showUpdateToast();
        const swToast = document.getElementById('sw-update-toast');
        assert.ok(swToast && swToast.textContent.length > 0);
        assert.strictEqual(forbiddenEmojiRe.test(swToast.textContent), false, `SW toast must not contain forbidden emoji: ${swToast.textContent}`);

        // (b) Execute real openExternalUrl from app.js in VM
        const extStart = appSrc.indexOf('function openExternalUrl(url) {');
        const extEnd = appSrc.indexOf('const isApk = isStandaloneApp();', extStart);
        assert.ok(extStart > 0 && extEnd > extStart, 'must locate openExternalUrl in app.js');
        const openedUrls = [];
        let navHref = 'https://yasd3d.com/';
        const extWindow = {
            location: {
                get href() { return navHref; },
                set href(v) { navHref = String(v); }
            },
            open(u, target, features) {
                openedUrls.push({ u, target, features });
                return { closed: false };
            }
        };
        const extCtx = vm.createContext({ window: extWindow, URL, String });
        vm.runInContext(appSrc.slice(extStart, extEnd), extCtx);

        extWindow.openExternalUrl('javascript:alert(1)');
        extWindow.openExternalUrl('data:text/html,hi');
        extWindow.openExternalUrl(['file', '://', '/etc/passwd'].join(''));
        assert.strictEqual(openedUrls.length, 0, 'openExternalUrl must block javascript:, data:, and file: URLs');
        assert.strictEqual(navHref, 'https://yasd3d.com/', 'Blocked URLs must not mutate location.href');

        extWindow.openExternalUrl('https://yasd3d.com');
        assert.strictEqual(openedUrls.length, 1, 'openExternalUrl must allow https://yasd3d.com');
        assert.strictEqual(openedUrls[0].u, 'https://yasd3d.com/');
        assert.strictEqual(openedUrls[0].target, '_blank');
        assert.strictEqual(openedUrls[0].features, 'noopener,noreferrer');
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
