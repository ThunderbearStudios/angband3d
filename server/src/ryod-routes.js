'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const RyodCompiler = require('./cartridges/ryod-compiler');
const RyodStoryBibles = require('../public/js/ryod-story-bibles');

const MAX_GEMINI_RESPONSE_BYTES = 512 * 1024;
const MAX_MEM_WEAVE_CACHE = 256;

function extractGeminiResponseText(parsed) {
    const parts = parsed && parsed.candidates && parsed.candidates[0] && parsed.candidates[0].content && parsed.candidates[0].content.parts;
    if (!Array.isArray(parts)) return '';
    return parts
        .filter((p) => p && !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('')
        .trim();
}

function postGeminiJson({ body, timeoutMs = 12000, geminiHttpsAgent, hasVertexCandidate, getGcpAuthContext, apiKey, model = 'gemini-3.8-flash' }) {
    const doHttps = (urlStr, headers) => new Promise((resolve, reject) => {
        const req = https.request(urlStr, {
            method: 'POST',
            agent: geminiHttpsAgent,
            timeout: timeoutMs,
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers }
        }, (resp) => {
            const chunks = [];
            let total = 0;
            let aborted = false;
            resp.on('data', (d) => {
                if (aborted) return;
                total += d.length;
                if (total > MAX_GEMINI_RESPONSE_BYTES) {
                    aborted = true;
                    resp.destroy();
                    reject(new Error('Gemini response too large'));
                    return;
                }
                chunks.push(d);
            });
            resp.on('end', () => {
                if (aborted) return;
                const text = Buffer.concat(chunks).toString('utf8');
                if (resp.statusCode < 200 || resp.statusCode >= 300) {
                    const err = new Error(`Gemini status ${resp.statusCode}`);
                    err.statusCode = resp.statusCode;
                    return reject(err);
                }
                try {
                    const parsed = JSON.parse(text);
                    const partText = extractGeminiResponseText(parsed);
                    if (!partText) return reject(new Error('Empty Gemini payload'));
                    const cleanJson = partText.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
                    resolve(JSON.parse(cleanJson));
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('timeout', () => { req.destroy(new Error('Gemini timeout')); });
        req.on('error', reject);
        req.write(body);
        req.end();
    });

    if (apiKey) {
        return doHttps(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            'x-goog-api-key': apiKey
        });
    }
    if (typeof hasVertexCandidate === 'function' && hasVertexCandidate() && typeof getGcpAuthContext === 'function') {
        const postVertex = (forceRefresh) => getGcpAuthContext({ forceRefresh }).then(({ token, projectId }) => {
            const vUrl = `https://aiplatform.googleapis.com/v1beta1/projects/${encodeURIComponent(projectId)}/locations/global/publishers/google/models/${model}:generateContent`;
            return doHttps(vUrl, { Authorization: `Bearer ${token}` });
        });
        return postVertex(false).catch((err) => (err && err.statusCode === 401 ? postVertex(true) : Promise.reject(err)));
    }
    return Promise.reject(new Error('No Gemini credentials configured'));
}

function sendJson(res, status, obj) {
    if (res.headersSent) return;
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
}

function readJsonBody(req, maxBytes = 32768) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        let done = false;
        req.on('data', (chunk) => {
            if (done) return;
            total += chunk.length;
            if (total > maxBytes) {
                done = true;
                reject(Object.assign(new Error('Payload too large'), { status: 413 }));
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (done) return;
            done = true;
            try {
                const raw = Buffer.concat(chunks).toString('utf8').trim();
                resolve(raw ? JSON.parse(raw) : {});
            } catch (_) {
                reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
            }
        });
        req.on('error', (err) => {
            if (done) return;
            done = true;
            reject(err);
        });
    });
}

function buildProceduralWeave(prompt, seed) {
    const cleanPrompt = String(prompt || 'Ancient Obsidian Labyrinth').trim().slice(0, 240);
    const seedNum = (Number(seed) >>> 0) || (parseInt(crypto.createHash('sha256').update(cleanPrompt).digest('hex').slice(0, 8), 16) >>> 0);
    const base = RyodCompiler.rollCoherentBlueprint({ prompt: cleanPrompt, seed: seedNum });
    let mapLayout = base.mapLayout || 'classic';
    if (/clockwork|gear|brass|vault|turret/.test(cleanPrompt.toLowerCase())) mapLayout = 'clockwork';
    else if (/lava|magma|volcan|island|caldera/.test(cleanPrompt.toLowerCase())) mapLayout = 'magma_islands';
    else if (/cathedral|arena|colosseum|temple/.test(cleanPrompt.toLowerCase())) mapLayout = 'cathedral';
    else if (/cavern|fungal|underdark|cave/.test(cleanPrompt.toLowerCase())) mapLayout = 'caverns';

    const snippet = cleanPrompt.replace(/[^A-Za-z0-9 '\-]/g, '').trim().slice(0, 32) || base.title;
    const wovenStory = {
        title: `${snippet} (${base.biome.toUpperCase()})`.slice(0, 58),
        subtitle: `Woven from: "${cleanPrompt.slice(0, 72)}"`,
        elderRumor: `Listen well, delver: ${cleanPrompt.slice(0, 120)} hides a traitor beside the deepest vault.`,
        nemesisName: base.nemesisName,
        nemesisTaunt: `So you dare tread into ${snippet}? Your bones will line my altar!`,
        actGuardians: [
            `Warden of ${snippet.slice(0, 20)}`,
            `Ashen Marshal`,
            `Chronicle Sentinel`,
            `Archon of the Rift`
        ],
        acts: base.acts
    };
    const preBp = RyodCompiler.normalizeConfig({ ...base, mapLayout, wovenStory });
    const storyBible = RyodStoryBibles.buildProceduralStoryBible({ ...preBp, wovenStory, title: wovenStory.title, subtitle: wovenStory.subtitle });
    const blueprint = RyodCompiler.normalizeConfig({ ...preBp, storyBible });
    return { source: 'procedural', blueprint };
}

function callGeminiWeave(prompt, deps) {
    const { geminiHttpsAgent, hasVertexCandidate, getGcpAuthContext, apiKey } = deps;
    const schema = {
        type: 'OBJECT',
        properties: {
            biome: { type: 'STRING' },
            mapLayout: { type: 'STRING' },
            heroOrigin: { type: 'STRING' },
            powerDiscipline: { type: 'STRING' },
            victoryMode: { type: 'STRING' },
            mutatorId: { type: 'STRING' },
            title: { type: 'STRING' },
            subtitle: { type: 'STRING' },
            premise: { type: 'STRING' },
            prologue: { type: 'STRING' },
            lorekeeperName: { type: 'STRING' },
            lorekeeperTitle: { type: 'STRING' },
            tradition: { type: 'STRING' },
            elderName: { type: 'STRING' },
            elderRumor: { type: 'STRING' },
            smithName: { type: 'STRING' },
            seerName: { type: 'STRING' },
            rivalName: { type: 'STRING' },
            rivalTitle: { type: 'STRING' },
            rivalMotive: { type: 'STRING' },
            relicName: { type: 'STRING' },
            relicLore: { type: 'STRING' },
            nemesisName: { type: 'STRING' },
            nemesisTrueName: { type: 'STRING' },
            nemesisWeakness: { type: 'STRING' },
            nemesisTaunt: { type: 'STRING' },
            nemesisWhispers: { type: 'ARRAY', items: { type: 'STRING' } },
            actTitles: { type: 'ARRAY', items: { type: 'STRING' } },
            actGuardians: { type: 'ARRAY', items: { type: 'STRING' } },
            loreTablets: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: { title: { type: 'STRING' }, text: { type: 'STRING' } },
                    required: ['title', 'text']
                }
            },
            dilemmaTitle: { type: 'STRING' },
            dilemmaVignette: { type: 'STRING' }
        },
        required: ['biome', 'mapLayout', 'heroOrigin', 'title', 'subtitle', 'premise', 'nemesisName', 'nemesisTrueName', 'nemesisTaunt']
    };
    const body = JSON.stringify({
        contents: [{
            role: 'user',
            parts: [{
                text: `Generate a deeply literary, cohesive roguelike campaign Story Bible JSON for theme: "${String(prompt || '').slice(0, 280)}".\nChoose biome from: obsidian, bioluminescent, catacombs, shadow_keep, chaos_rift, frozen_wastes, gilded_treasury.\nChoose mapLayout from: classic, caverns, cathedral, clockwork, magma_islands.\nChoose heroOrigin from: warrior, mage, rogue, ranger, priest, red_dragon, beholder, arch_lich, vampire_scion, iron_golem, minotaur.\nChoose powerDiscipline from: arcane, songs, piety, martial, blood_shadow.\nChoose victoryMode from: boss_kill, three_runes, ascension, relic_ascent.\nProvide a complete cast (elderName, smithName, seerName, rivalName/Title/Motive), lorekeeperName/Title, relicName/Lore, 5 actTitles, 4 actGuardians, nemesisTrueName + 3 whispers, 6 short loreTablets, and 1 moral shrine dilemma.`
            }]
        }],
        generationConfig: {
            maxOutputTokens: 2048,
            temperature: 0.7,
            responseMimeType: 'application/json',
            responseSchema: schema
        }
    });

    return postGeminiJson({ body, timeoutMs: 12000, geminiHttpsAgent, hasVertexCandidate, getGcpAuthContext, apiKey });
}

function createRyodRoutes(deps = {}) {
    const {
        getSaveDirsForRealm,
        ryodLimiter,
        clientIp,
        geminiHttpsAgent,
        hasVertexCandidate,
        getGcpAuthContext
    } = deps;
    const memWeaveCache = new Map();

    function getMemCache(key) {
        if (!memWeaveCache.has(key)) return undefined;
        const val = memWeaveCache.get(key);
        memWeaveCache.delete(key);
        memWeaveCache.set(key, val);
        return val;
    }

    function setMemCache(key, value) {
        if (memWeaveCache.has(key)) {
            memWeaveCache.delete(key);
        } else if (memWeaveCache.size >= MAX_MEM_WEAVE_CACHE) {
            const oldest = memWeaveCache.keys().next().value;
            if (oldest !== undefined) memWeaveCache.delete(oldest);
        }
        memWeaveCache.set(key, value);
    }

    function getRyodSubdir(subName) {
        const dirs = typeof getSaveDirsForRealm === 'function' ? getSaveDirsForRealm('ryod') : [];
        const base = dirs[0] || path.resolve(process.cwd(), 'lib/save/ryod');
        const target = path.join(base, subName);
        fs.mkdirSync(target, { recursive: true });
        return target;
    }

    function readJsonFileSafe(filePath, fallback) {
        try {
            if (!fs.existsSync(filePath)) return fallback;
            return JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (_) {
            return fallback;
        }
    }

    function writeJsonFileSafe(filePath, data) {
        const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        try {
            fs.renameSync(tmp, filePath);
        } catch (err) {
            try { fs.unlinkSync(tmp); } catch (_) {}
            throw err;
        }
    }

    function checkRateLimit(req, res) {
        if (typeof ryodLimiter === 'function' && typeof clientIp === 'function') {
            const wait = ryodLimiter(clientIp(req));
            if (wait > 0) {
                sendJson(res, 429, { error: `Rate limit exceeded. Retry in ${wait}s.` });
                return true;
            }
        }
        return false;
    }

    function handleRyodRoute(req, res, urlObj, pathname) {
        if (pathname === '/api/ryod/weave' && req.method === 'POST') {
            if (checkRateLimit(req, res)) return true;
            readJsonBody(req).then(async (body) => {
                const prompt = String(body.prompt || '').trim().slice(0, 280);
                if (!prompt) {
                    sendJson(res, 400, { error: 'prompt is required' });
                    return;
                }
                const seedNum = body.seed != null ? (Number(body.seed) >>> 0) : null;
                const cacheKey = crypto.createHash('sha256').update(`${prompt.toLowerCase()}|${seedNum || ''}`).digest('hex').slice(0, 24);
                const memHit = getMemCache(cacheKey);
                if (memHit) {
                    sendJson(res, 200, { ...memHit, cached: true });
                    return;
                }
                const cacheFile = path.join(getRyodSubdir('.weave-cache'), `${cacheKey}.json`);
                const diskCached = readJsonFileSafe(cacheFile, null);
                if (diskCached && diskCached.blueprint) {
                    setMemCache(cacheKey, diskCached);
                    sendJson(res, 200, { ...diskCached, cached: true });
                    return;
                }

                const apiKey = String(req.headers['x-api-key'] || process.env.GEMINI_API_KEY || '').trim();
                let result = null;
                if (apiKey || (typeof hasVertexCandidate === 'function' && hasVertexCandidate())) {
                    try {
                        const rawAi = await callGeminiWeave(prompt, { geminiHttpsAgent, hasVertexCandidate, getGcpAuthContext, apiKey });
                        const seed = seedNum || (parseInt(cacheKey.slice(0, 8), 16) >>> 0);
                        const wovenStory = {
                            title: String(rawAi.title || '').slice(0, 64),
                            subtitle: String(rawAi.subtitle || '').slice(0, 96),
                            elderRumor: String(rawAi.elderRumor || '').slice(0, 220),
                            nemesisName: String(rawAi.nemesisName || '').slice(0, 64),
                            nemesisTaunt: String(rawAi.nemesisTaunt || '').slice(0, 140),
                            actGuardians: Array.isArray(rawAi.actGuardians) ? rawAi.actGuardians.slice(0, 4) : undefined
                        };
                        const preBp = RyodCompiler.normalizeConfig({
                            seed,
                            biome: rawAi.biome,
                            mapLayout: rawAi.mapLayout,
                            heroOrigin: rawAi.heroOrigin,
                            powerDiscipline: rawAi.powerDiscipline,
                            victoryMode: rawAi.victoryMode,
                            mutatorId: rawAi.mutatorId,
                            wovenStory
                        });
                        const aiBibleRaw = {
                            title: rawAi.title || preBp.title,
                            subtitle: rawAi.subtitle || preBp.subtitle,
                            premise: rawAi.premise || rawAi.elderRumor,
                            prologue: rawAi.prologue,
                            lorekeeper: {
                                name: rawAi.lorekeeperName,
                                title: rawAi.lorekeeperTitle,
                                tradition: rawAi.tradition
                            },
                            relic: { name: rawAi.relicName, lore: rawAi.relicLore },
                            townCast: {
                                elder: { name: rawAi.elderName },
                                smith: { name: rawAi.smithName },
                                seer: { name: rawAi.seerName }
                            },
                            rival: {
                                name: rawAi.rivalName,
                                title: rawAi.rivalTitle,
                                motive: rawAi.rivalMotive
                            },
                            acts: Array.isArray(rawAi.actTitles) && rawAi.actTitles.length === 5
                                ? rawAi.actTitles.map((t, i) => ({
                                    act: ['I', 'II', 'III', 'IV', 'V'][i],
                                    title: t,
                                    guardianName: (Array.isArray(rawAi.actGuardians) && rawAi.actGuardians[i]) || (i === 4 ? rawAi.nemesisName : undefined)
                                }))
                                : undefined,
                            loreTablets: rawAi.loreTablets,
                            nemesis: {
                                name: rawAi.nemesisName,
                                trueName: rawAi.nemesisTrueName,
                                weaknessDesc: rawAi.nemesisWeakness,
                                whispers: rawAi.nemesisWhispers,
                                phase2Taunt: rawAi.nemesisTaunt
                            },
                            shrineDilemmas: rawAi.dilemmaTitle ? [{ title: rawAi.dilemmaTitle, vignette: rawAi.dilemmaVignette }] : undefined
                        };
                        const storyBible = RyodStoryBibles.sanitizeStoryBible(aiBibleRaw, preBp);
                        const blueprint = RyodCompiler.normalizeConfig({ ...preBp, storyBible });
                        result = { source: 'gemini-3.8-flash', blueprint };
                    } catch (_) {
                        result = null;
                    }
                }
                if (!result) {
                    result = buildProceduralWeave(prompt, seedNum);
                }
                setMemCache(cacheKey, result);
                try { writeJsonFileSafe(cacheFile, result); } catch (_) {}
                sendJson(res, 200, { ...result, cached: false });
            }).catch((err) => {
                sendJson(res, err.status || 400, { error: err.message || 'Invalid weave request' });
            });
            return true;
        }

        if (pathname === '/api/ryod/daily-leaderboard') {
            const rawDate = urlObj.searchParams.get('date') || '';
            const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);
            const filePath = path.join(getRyodSubdir('.leaderboard'), `${dateKey}.json`);
            if (req.method === 'GET' || req.method === 'HEAD') {
                const entries = readJsonFileSafe(filePath, []);
                sendJson(res, 200, { date: dateKey, entries: Array.isArray(entries) ? entries.slice(0, 50) : [] });
                return true;
            }
            if (req.method === 'POST') {
                if (checkRateLimit(req, res)) return true;
                readJsonBody(req).then((body) => {
                    const postDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : dateKey;
                    const targetPath = path.join(getRyodSubdir('.leaderboard'), `${postDate}.json`);
                    const current = readJsonFileSafe(targetPath, []);
                    const list = Array.isArray(current) ? current.slice() : [];
                    const entry = {
                        heroName: String(body.heroName || 'Wanderer').replace(/[^A-Za-z0-9 '\-_]/g, '').slice(0, 28) || 'Wanderer',
                        score: Math.max(0, Math.min(9999999, Math.round(Number(body.score) || 0))),
                        pactHeat: Math.max(0, Math.min(20, Math.round(Number(body.pactHeat) || 0))),
                        depth: Math.max(0, Math.min(99, Math.round(Number(body.depth) || 1))),
                        turns: Math.max(0, Math.min(999999, Math.round(Number(body.turns) || 0))),
                        winner: Boolean(body.winner),
                        avatarId: body.avatarId ? String(body.avatarId).slice(0, 24) : null,
                        ryodHash: body.ryodHash ? String(body.ryodHash).slice(0, 24) : '',
                        trophies: Array.isArray(body.trophies) ? body.trophies.slice(0, 10).map(t => String(t).slice(0, 28)) : [],
                        ts: new Date().toISOString()
                    };
                    list.push(entry);
                    list.sort((a, b) => (b.score - a.score) || ((b.winner ? 1 : 0) - (a.winner ? 1 : 0)) || (a.turns - b.turns));
                    const top50 = list.slice(0, 50);
                    writeJsonFileSafe(targetPath, top50);
                    sendJson(res, 200, { ok: true, date: postDate, entry, entries: top50 });
                }).catch((err) => {
                    sendJson(res, err.status || 400, { error: err.message || 'Invalid leaderboard submission' });
                });
                return true;
            }
        }

        if (pathname === '/api/ryod/bones') {
            const rawHash = urlObj.searchParams.get('hash') || '';
            const safeHash = /^[A-Za-z0-9_-]{4,32}$/.test(rawHash) ? rawHash : '';
            if (req.method === 'GET' || req.method === 'HEAD') {
                if (!safeHash) {
                    sendJson(res, 400, { error: 'Valid hash query param is required' });
                    return true;
                }
                const filePath = path.join(getRyodSubdir('.bones'), `${safeHash}.json`);
                const ghosts = readJsonFileSafe(filePath, []);
                sendJson(res, 200, { hash: safeHash, ghosts: Array.isArray(ghosts) ? ghosts.slice(0, 3) : [] });
                return true;
            }
            if (req.method === 'POST') {
                if (checkRateLimit(req, res)) return true;
                readJsonBody(req).then((body) => {
                    const postHash = /^[A-Za-z0-9_-]{4,32}$/.test(String(body.hash || safeHash)) ? String(body.hash || safeHash) : '';
                    if (!postHash) {
                        sendJson(res, 400, { error: 'Valid ryodHash is required' });
                        return;
                    }
                    const filePath = path.join(getRyodSubdir('.bones'), `${postHash}.json`);
                    const existing = readJsonFileSafe(filePath, []);
                    const list = Array.isArray(existing) ? existing.slice() : [];
                    const ghost = {
                        name: String(body.name || 'Fallen Hero').replace(/[^A-Za-z0-9 '\-_]/g, '').slice(0, 28) || 'Fallen Hero',
                        depth: Math.max(1, Math.min(30, Math.round(Number(body.depth) || 1))),
                        hp: Math.max(20, Math.min(400, Math.round(Number(body.hp) || 40))),
                        dmg: Math.max(6, Math.min(60, Math.round(Number(body.dmg) || 12))),
                        diedFrom: String(body.diedFrom || 'the depths').slice(0, 48),
                        quote: String(body.quote || 'Beware the dark...').slice(0, 72),
                        ts: new Date().toISOString()
                    };
                    list.unshift(ghost);
                    const bounded = list.slice(0, 3);
                    writeJsonFileSafe(filePath, bounded);
                    sendJson(res, 200, { ok: true, hash: postHash, ghosts: bounded });
                }).catch((err) => {
                    sendJson(res, err.status || 400, { error: err.message || 'Invalid bones upload' });
                });
                return true;
            }
        }

        if (pathname === '/api/ryod/epilogue' && req.method === 'POST') {
            if (checkRateLimit(req, res)) return true;
            readJsonBody(req, 16384).then(async (body) => {
                const runData = (body && body.runData && typeof body.runData === 'object') ? body.runData : body;
                const sb = (body && body.storyBible && typeof body.storyBible === 'object') ? body.storyBible : null;
                if (!runData || !runData.heroName) {
                    sendJson(res, 400, { error: 'runData.heroName is required' });
                    return;
                }
                const epiKey = crypto.createHash('sha256').update(JSON.stringify({
                    h: runData.heroName, w: runData.worldTitle, d: runData.depth, win: Boolean(runData.winner),
                    rv: runData.rivalState, tn: Boolean(runData.trueNameInvoked), t: runData.tabletsCount
                })).digest('hex').slice(0, 24);
                const memEpi = getMemCache(`epi:${epiKey}`);
                if (memEpi) {
                    sendJson(res, 200, { ...memEpi, cached: true });
                    return;
                }
                const apiKey = String(req.headers['x-api-key'] || process.env.GEMINI_API_KEY || '').trim();
                let epilogue = null;
                if (apiKey || (typeof hasVertexCandidate === 'function' && hasVertexCandidate())) {
                    try {
                        const schema = {
                            type: 'OBJECT',
                            properties: {
                                title: { type: 'STRING' },
                                epitaph: { type: 'STRING' },
                                badge: { type: 'STRING' },
                                paragraphs: { type: 'ARRAY', items: { type: 'STRING' } }
                            },
                            required: ['title', 'epitaph', 'paragraphs']
                        };
                        const epBody = JSON.stringify({
                            contents: [{ role: 'user', parts: [{ text: `Write a vivid 3-paragraph literary roguelike campaign epilogue JSON for run: ${JSON.stringify(runData).slice(0, 1800)}` }] }],
                            generationConfig: { maxOutputTokens: 1024, temperature: 0.75, responseMimeType: 'application/json', responseSchema: schema }
                        });
                        const rawEp = await postGeminiJson({ body: epBody, timeoutMs: 6000, geminiHttpsAgent, hasVertexCandidate, getGcpAuthContext, apiKey });
                        if (rawEp && Array.isArray(rawEp.paragraphs) && rawEp.paragraphs.length >= 2) {
                            const clean = s => String(s || '').replace(/[<>]/g, '').trim();
                            epilogue = {
                                source: 'gemini-3.8-flash',
                                title: clean(rawEp.title).slice(0, 72) || `${runData.worldTitle || 'Forged Realm'} Chronicle`,
                                epitaph: clean(rawEp.epitaph).slice(0, 120),
                                badge: clean(rawEp.badge || (runData.winner ? 'VICTORY CHRONICLE' : 'FALLEN MYTH')).slice(0, 32),
                                paragraphs: rawEp.paragraphs.slice(0, 3).map(p => clean(p).slice(0, 420))
                            };
                        }
                    } catch (_) { epilogue = null; }
                }
                if (!epilogue) {
                    epilogue = RyodStoryBibles.composeDeterministicEpilogue(runData, sb);
                }
                setMemCache(`epi:${epiKey}`, epilogue);
                sendJson(res, 200, { ...epilogue, cached: false });
            }).catch((err) => {
                sendJson(res, err.status || 400, { error: err.message || 'Invalid epilogue request' });
            });
            return true;
        }

        return false;
    }

    return { handleRyodRoute };
}

module.exports = { createRyodRoutes, buildProceduralWeave, extractGeminiResponseText };
