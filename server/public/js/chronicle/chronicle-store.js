/**
 * ChronicleStore — Independent Story Persistence & Portability Engine
 * Manages standalone .chronicle.json files, localStorage persistence,
 * Epoch compression, and the in-universe "Torch Passes" character bridge.
 */

class ChronicleStore {
    static STORAGE_KEY = 'angband3d_active_chronicle';
    static MAX_EXPANDED_CHAPTERS = 25; // Keep 25 recent passages expanded, compress older into epochs

    static getStorageKey(realmKey = 'angband') {
        const rk = (realmKey || (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : 'angband')).toLowerCase().trim();
        return `angband3d_active_chronicle_${rk}`;
    }

    static createNewChronicle(hero, realmKey = 'angband') {
        const name = (hero && hero.name) ? hero.name : 'Adventurer';
        const race = (hero && hero.race) ? hero.race : 'Human';
        const heroClass = (hero && hero.class) ? hero.class : 'Warrior';
        const rk = (realmKey || (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : 'angband')).toLowerCase();

        let title = `The Chronicles of ${name}`;
        let rolling = '';

        if (rk === 'silq') {
            title = `The Lay of ${name}`;
            rolling = `${name}, a ${race} ${heroClass}, crossed into the gates of Angband in the First Age of Beleriand, seeking to wrest a Silmaril from Morgoth's Iron Crown.`;
        } else if (rk === 'frogcomposband') {
            title = `The Amber Chronicles of ${name}`;
            rolling = `${name}, an intrepid ${race} ${heroClass}, stepped forth from the Outpost crossroads to walk the Shadows of the boundless Multiverse.`;
        } else if (rk === 'hengband') {
            title = `The Legend of ${name}`;
            rolling = `${name}, a disciplined ${race} ${heroClass}, embarked upon the path of Bushido and Eastern Mythos, seeking honor and vanquishing yokai beneath the earth.`;
        } else if (rk === 'nethack') {
            title = `The Delphic Scrolls of ${name}`;
            rolling = `${name}, a ${race} ${heroClass}, descended into the Mazes of Menace alongside a faithful companion to claim the Amulet of Yendor for their deity.`;
        } else if (rk === 'dcss') {
            title = `The Zot Annals of ${name}`;
            rolling = `${name}, a ${race} ${heroClass}, crossed the threshold of the Dungeon to gather three Runes of Zot and seize the Orb of Zot.`;
        } else if (rk === 'brogue') {
            title = `The Cavern Ledger of ${name}`;
            rolling = `${name}, a lone ${race} delver, stepped into the bioluminescent Caverns of Doom to claim the Amulet of Yendor on Depth 26 through wit and enchantment.`;
        } else if (rk === 'rogue') {
            title = `The Doom Parchment of ${name}`;
            rolling = `${name}, a ${race} ${heroClass}, entered the original 1980 Dungeons of Doom to retrieve the Amulet of Yendor from the twenty-sixth floor.`;
        } else if (rk === 'ryod') {
            const bp = (typeof window !== 'undefined' && window.__activeRyodBlueprint) || null;
            const worldTitle = (bp && bp.title) ? bp.title : 'The Rolled Realm';
            const bossName = (bp && bp.nemesisName) ? bp.nemesisName : 'the Overlord';
            const relicName = (bp && bp.goalItemName) ? bp.goalItemName : 'the Crown Relic';
            title = `${worldTitle}: Saga of ${name}`;
            rolling = `${name}, a ${race} ${heroClass}, entered ${worldTitle} to vanquish ${bossName} and claim ${relicName}.`;
        } else {
            title = `The Chronicles of ${name}`;
            const backstory = (typeof ChronicleGrounder !== 'undefined' && ChronicleGrounder.formatBackstorySummary) ? ChronicleGrounder.formatBackstorySummary(hero) : '';
            rolling = backstory ? `${name}, a ${race} ${heroClass} (${backstory}), arrived at the frontier town above Angband to begin their descent.` : `${name}, a ${race} ${heroClass}, arrived in the frontier town above Angband to begin their descent into the Iron Hell.`;
        }

        return {
            version: '1.0',
            realm: rk,
            id: 'chronicle_' + rk + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
            created_at: Date.now(),
            last_updated: Date.now(),
            title: title,
            protagonists: [{
                name: name,
                race: race,
                class: heroClass,
                status: 'Active',
                started_depth: (hero && typeof hero.depth === 'number') ? hero.depth : 0,
                start_time: Date.now()
            }],
            current_protagonist_idx: 0,
            rolling_summary: rolling,
            isManuallyImported: false,
            arcState: {
                nemeses: {},
                nemesisGrudges: {},
                signatureArmament: null,
                signatureMagic: null,
                delveScars: [],
                activeThreads: [],
                deepestDepthFt: (hero && typeof hero.depth === 'number') ? hero.depth * 50 : 0,
                questStage: 0
            },
            chapters: [],
            epochs: [] // Compressed summaries of ancient chapters
        };
    }

    static isMatchingHero(chronicle, activeHero) {
        return this.checkCompatibility(chronicle, activeHero).compatible;
    }

    static loadActive(realmKey = null) {
        const rk = (realmKey || (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : 'angband')).toLowerCase();
        try {
            const specificKey = this.getStorageKey(rk);
            let raw = localStorage.getItem(specificKey);
            if (!raw && rk === 'angband') {
                // Fallback to legacy single key for backwards compatibility
                raw = localStorage.getItem(this.STORAGE_KEY);
            }
            if (!raw) return null;
            return JSON.parse(raw);
        } catch (err) {
            console.warn('[ChronicleStore] Failed to load active chronicle from localStorage:', err);
            return null;
        }
    }

    static saveActive(chronicle, realmKey = null) {
        if (!chronicle) return false;
        try {
            chronicle.last_updated = Date.now();
            this.enforceStorageLimits(chronicle);
            const rk = (realmKey || chronicle.realm || (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : 'angband')).toLowerCase();
            chronicle.realm = rk;
            const specificKey = this.getStorageKey(rk);
            localStorage.setItem(specificKey, JSON.stringify(chronicle));
            if (rk === 'angband') {
                try { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(chronicle)); } catch (_) {}
            }
            return true;
        } catch (err) {
            console.error('[ChronicleStore] Storage quota hit / write failure:', err);
            return false;
        }
    }

    static appendChapter(chronicle, chapter) {
        if (!chronicle || !chapter) return;
        chapter.chapter_num = chronicle.chapters.length + 1;
        chapter.timestamp = Date.now();
        if (!chapter.paragraphs || chapter.paragraphs.length === 0) {
            chapter.paragraphs = [{
                prose: chapter.prose,
                dialogue: chapter.dialogue || null,
                insight: chapter.insight || null,
                isLorekeeper: chapter.isLorekeeper || false,
                timestamp: chapter.timestamp
            }];
        }
        chronicle.chapters.push(chapter);
        chronicle.rolling_summary = chapter.summary || chapter.prose.substring(0, 180) + '...';
        this.saveActive(chronicle);
    }

    /**
     * Appends a continuous flowing narrative paragraph to the active chapter
     * without creating a new chapter header, keeping the saga flowing.
     */
    static appendParagraph(chronicle, entry) {
        if (!chronicle || !entry) return null;
        if (!chronicle.chapters || chronicle.chapters.length === 0) {
            const initialChapter = {
                title: 'The Journey Begins',
                depth: entry.depth || 0,
                prose: entry.prose,
                dialogue: entry.dialogue || null,
                insight: entry.insight || null,
                paragraphs: [{
                    prose: entry.prose,
                    dialogue: entry.dialogue || null,
                    insight: entry.insight || null,
                    isLorekeeper: entry.isLorekeeper || false,
                    timestamp: Date.now()
                }]
            };
            this.appendChapter(chronicle, initialChapter);
            return initialChapter;
        }

        const currentChapter = chronicle.chapters[chronicle.chapters.length - 1];
        if (!currentChapter.paragraphs) {
            currentChapter.paragraphs = [{
                prose: currentChapter.prose,
                dialogue: currentChapter.dialogue || null,
                insight: currentChapter.insight || null,
                timestamp: currentChapter.timestamp || Date.now()
            }];
        }
        currentChapter.paragraphs.push({
            prose: entry.prose,
            dialogue: entry.dialogue || null,
            insight: entry.insight || null,
            isLorekeeper: entry.isLorekeeper || false,
            timestamp: Date.now()
        });
        currentChapter.prose = currentChapter.paragraphs.map(p => p.prose).join('\n\n');
        chronicle.rolling_summary = entry.summary || entry.prose.substring(0, 180) + '...';
        this.saveActive(chronicle);
        return currentChapter;
    }

    /**
     * Prevents localStorage quota overflow by compressing old chapters
     * and maintaining only the last N base64 thumbnails.
     */
    static enforceStorageLimits(chronicle) {
        if (!chronicle || !chronicle.chapters) return;

        // Epoch Compression: If passage count exceeds threshold, compress the oldest 15
        if (chronicle.chapters.length > this.MAX_EXPANDED_CHAPTERS) {
            const numToCompress = chronicle.chapters.length - 15;
            const oldestSlice = chronicle.chapters.splice(0, numToCompress);
            
            const epochStart = oldestSlice[0].chapter_num || 1;
            const epochEnd = oldestSlice[oldestSlice.length - 1].chapter_num || oldestSlice.length;
            const combinedSummary = oldestSlice.map(c => c.prose).join(' ');

            chronicle.epochs = chronicle.epochs || [];
            chronicle.epochs.push({
                chapters_range: `Passages ${epochStart}–${epochEnd}`,
                summary: combinedSummary.substring(0, 500) + '...',
                timestamp: Date.now()
            });
            if (chronicle.epochs.length > 30) {
                chronicle.epochs.splice(0, chronicle.epochs.length - 30);
            }
        }
    }

    /**
     * Reconciles an imported chronicle with the active player.
     * Detects if the story belongs to this hero or if "The Torch Passes" bridge is needed.
     */
    static checkCompatibility(chronicle, activeHero) {
        if (!chronicle || !chronicle.protagonists || chronicle.protagonists.length === 0) {
            return { compatible: true, isNewHero: false };
        }

        const currentProtag = chronicle.protagonists[chronicle.current_protagonist_idx] || chronicle.protagonists[0];
        const heroName = (activeHero && activeHero.name) ? activeHero.name.toLowerCase() : 'adventurer';
        const heroRace = (activeHero && activeHero.race) ? activeHero.race : '';
        const heroClass = (activeHero && activeHero.class) ? activeHero.class : '';

        const isExactMatch = currentProtag.name.toLowerCase() === heroName &&
            (!heroRace || currentProtag.race === heroRace) &&
            (!heroClass || currentProtag.class === heroClass);

        return {
            compatible: isExactMatch,
            isNewHero: !isExactMatch,
            previousProtagonist: currentProtag,
            newProtagonist: {
                name: (activeHero && activeHero.name) ? activeHero.name : 'Adventurer',
                race: heroRace || 'Human',
                class: heroClass || 'Warrior',
                depth: (activeHero && typeof activeHero.depth === 'number') ? activeHero.depth : 0
            }
        };
    }

    /**
     * Executes "The Torch Passes" bridge chapter into the chronicle
     */
    static passTorch(chronicle, newHero, bridgeProse) {
        const prev = chronicle.protagonists[chronicle.current_protagonist_idx];
        if (prev) {
            prev.status = 'Fallen in the Deeps';
            prev.end_time = Date.now();
        }

        chronicle.protagonists.push({
            name: newHero.name,
            race: newHero.race,
            class: newHero.class,
            status: 'Active',
            started_depth: newHero.depth || 0,
            start_time: Date.now()
        });
        chronicle.current_protagonist_idx = chronicle.protagonists.length - 1;

        // Record the Hand-off Chapter
        const bridgeChapter = {
            chapter_num: chronicle.chapters.length + 1,
            title: `Interlude: The Fallen Hero's Tome`,
            depth: newHero.depth || 0,
            timestamp: Date.now(),
            prose: bridgeProse,
            is_bridge: true
        };
        chronicle.chapters.push(bridgeChapter);
        chronicle.rolling_summary = `${newHero.name} the ${newHero.race} ${newHero.class} discovered the waterlogged journal of ${prev ? prev.name : 'the fallen'} in the dark, claiming the quest as their own.`;
        this.saveActive(chronicle);
        return bridgeChapter;
    }

    // --- Export Generators ---

    static exportAsJson(chronicle) {
        return JSON.stringify(chronicle, null, 2);
    }

    static exportAsMarkdown(chronicle) {
        if (!chronicle) return '';
        const prots = Array.isArray(chronicle.protagonists) ? chronicle.protagonists : [];
        const currentHero = prots[chronicle.current_protagonist_idx] || {};
        const chapters = Array.isArray(chronicle.chapters) ? chronicle.chapters : [];
        let md = `# ${chronicle.title || 'The Chronicles of Angband'}\n\n`;
        md += `* **Protagonist**: ${currentHero.name || 'Wanderer'} (${currentHero.race || 'Unknown'} ${currentHero.class || 'Hero'})\n`;
        md += `* **Recorded**: ${new Date(chronicle.created_at || Date.now()).toLocaleDateString()}\n`;
        md += `* **Total Chapters**: ${chapters.length}\n\n---\n\n`;

        if (chronicle.epochs && chronicle.epochs.length > 0) {
            md += `## 📜 Ancient Annals\n\n`;
            for (const ep of chronicle.epochs) {
                md += `### ${ep.chapters_range}\n${ep.summary}\n\n`;
            }
            md += `---\n\n`;
        }

        for (const entry of chapters) {
            const depthText = (entry.depth !== undefined && entry.depth !== null)
                ? (entry.depth === 0 ? 'Town' : `${entry.depth * 50}ft`)
                : null;
            if (depthText) {
                md += `*${depthText}*\n\n`;
            }
            md += `${entry.prose}\n\n`;
            if (entry.dialogue) {
                md += `> **${entry.dialogue.speaker}**: *"${entry.dialogue.text}"*\n\n`;
            }
            if (entry.insight) {
                md += `💡 *Lorekeeper's Insight*: ${entry.insight}\n\n`;
            }
            md += `---\n\n`;
        }

        return md;
    }

    static sanitizeImportedJson(val) {
        if (val === null || typeof val !== 'object') return val;
        if (Array.isArray(val)) return val.map(v => this.sanitizeImportedJson(v));
        const out = {};
        for (const k of Object.keys(val)) {
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
            out[k] = this.sanitizeImportedJson(val[k]);
        }
        return out;
    }

    static exportAsStandaloneHtml(chronicle) {
        const ch = (chronicle && typeof chronicle === 'object') ? chronicle : {};
        const escHtml = (s) => String(s || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        const safeImgRe = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
        const title = escHtml(ch.title || 'Chronicles of Angband');
        const realm = escHtml((ch.realm || 'angband').toUpperCase());
        const chapters = Array.isArray(ch.chapters) ? ch.chapters : [];
        let body = `<h1>${title}</h1><p class="meta">Realm: ${realm} • Chapters: ${chapters.length}</p><hr>`;
        for (let i = 0; i < chapters.length; i++) {
            const c = chapters[i];
            if (!c || typeof c !== 'object') continue;
            const cNum = Number(c.chapter_num) || (i + 1);
            const depthLbl = c.depth ? `${Number(c.depth) * 50}ft` : 'Town';
            const cls = (c.isDeath || c.type === 'HERO_DEATH') ? 'chapter chapter-death' : 'chapter';
            body += `<article class="${cls}"><h2>Chapter ${cNum}${c.title ? ': ' + escHtml(c.title) : ''} <small>(${escHtml(depthLbl)})</small></h2>`;
            if (c.sketchUrl && safeImgRe.test(String(c.sketchUrl))) {
                body += `<img src="${escHtml(c.sketchUrl)}" alt="Chapter ${cNum} illustration">`;
            }
            const paras = Array.isArray(c.paragraphs) && c.paragraphs.length ? c.paragraphs : [c];
            for (const p of paras) {
                if (!p || typeof p !== 'object') continue;
                if (p.prose) body += `<p>${escHtml(p.prose)}</p>`;
                if (p.dialogue) body += `<blockquote>${escHtml(p.dialogue)}</blockquote>`;
                if (p.insight) body += `<p class="insight"><strong>${(c.isDeath || p.isDeath) ? 'Epitaph' : 'Lorekeeper'}:</strong> ${escHtml(p.insight)}</p>`;
            }
            body += `</article><hr>`;
        }

        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;">
<title>${title}</title>
<style>
body { background: #0f1218; color: #c8cdd6; font-family: Georgia, serif; line-height: 1.65; max-width: 780px; margin: 40px auto; padding: 20px; }
h1, h2 { color: #e5c368; border-bottom: 1px solid rgba(212, 175, 82, 0.3); padding-bottom: 6px; }
.meta { color: #94a3b8; font-size: 0.9rem; }
.chapter-death { border-left: 3px solid #991b1b; padding-left: 14px; }
blockquote { border-left: 3px solid #d4af52; padding: 6px 12px; margin: 10px 0; background: rgba(212, 175, 82, 0.08); font-style: italic; color: #e5e7eb; }
.insight { color: #d4af52; font-size: 0.95rem; }
img { max-width: 100%; border-radius: 6px; border: 1px solid rgba(212, 175, 82, 0.4); margin: 10px 0; }
hr { border: 0; border-top: 1px solid rgba(212, 175, 82, 0.2); margin: 26px 0; }
</style>
</head>
<body>${body}</body>
</html>`;
    }
}

if (typeof window !== 'undefined') {
    window.ChronicleStore = ChronicleStore;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChronicleStore;
}

