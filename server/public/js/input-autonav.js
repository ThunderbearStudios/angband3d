/**
 * input-autonav.js — A* Minimap Pathfinding, BFS Auto-Explore & StreetView Safe-Nav.
 * Extracted from input.js (Wave 0) to enforce modular LOC budgets with zero behavioral drift.
 */
(function (root) {
    'use strict';

    function attachAutoNav(InputControllerClass) {
        if (!InputControllerClass || !InputControllerClass.prototype) return;
        const InputProto = InputControllerClass.prototype;

        InputProto.isAutoNavigating = function isAutoNavigating() {
            return Boolean(this._autoNav && this._autoNav.active);
        };

        InputProto.getWorldDirectionKey = function getWorldDirectionKey(dx, dy) {
            if (dx === 0 && dy === -1) return 'up';
            if (dx === 1 && dy === -1) return 'pageup';
            if (dx === 1 && dy === 0) return 'right';
            if (dx === 1 && dy === 1) return 'pagedown';
            if (dx === 0 && dy === 1) return 'down';
            if (dx === -1 && dy === 1) return 'end';
            if (dx === -1 && dy === 0) return 'left';
            if (dx === -1 && dy === -1) return 'home';
            return null;
        };

        InputProto._readMapFlag = function _readMapFlag(flagStr, x, w) {
            if (!flagStr || x < 0) return 0;
            const mapW = Math.max(1, Number(w) || 1);
            const stride = flagStr.length >= mapW * 2 ? 2 : 1;
            const start = x * stride;
            if (start >= flagStr.length) return 0;
            return parseInt(flagStr.slice(start, start + stride), 16) || 0;
        };

        InputProto._canStepDiagonally = function _canStepDiagonally(map, cx, cy, dx, dy, outdoors = false, targetIsDoor = false, realm = '') {
            if (dx === 0 || dy === 0) return { ok: true, cornerPenalty: 0 };
            const o1 = this._isTileWalkableForNav(map, cx + dx, cy, false, outdoors, realm);
            const o2 = this._isTileWalkableForNav(map, cx, cy + dy, false, outdoors, realm);
            if (!o1.walkable && !o2.walkable) return { ok: false, cornerPenalty: 0 };
            if (targetIsDoor && (!o1.walkable || !o2.walkable)) return { ok: false, cornerPenalty: 0 };
            return { ok: true, cornerPenalty: (!o1.walkable || !o2.walkable) ? 0.35 : 0 };
        };

        InputProto._isTileWalkableForNav = function _isTileWalkableForNav(map, x, y, allowUnexplored = false, outdoors = false, realm = '') {
            const unwalk = { walkable: false, cost: Infinity, isClosedDoor: false, isTrap: false, isStore: false };
            if (!map || !Array.isArray(map.rows)) return unwalk;
            const h = map.h || map.rows.length;
            const w = map.w || (map.rows[0] && map.rows[0].g ? map.rows[0].g.length : 0);
            if (y < 0 || y >= h || x < 0 || x >= w) return unwalk;
            const row = map.rows[y];
            if (!row) return unwalk;

            const gCh = (row.g && x < row.g.length) ? row.g[x] : ' ';
            const tCh = (row.t && x < row.t.length) ? row.t[x] : '';
            const ch = (tCh && tCh !== ' ') ? tCh : gCh;
            const feat = this.getFeatAt ? this.getFeatAt(map, x, y) : 0;
            const flagStr = row.l || row.v;
            if (!allowUnexplored && !outdoors) {
                if (flagStr && x * (flagStr.length >= w * 2 ? 2 : 1) < flagStr.length) {
                    const flag = this._readMapFlag(flagStr, x, w);
                    if ((flag & 0x3) === 0) return unwalk;
                } else if (ch === ' ' && feat === 0) {
                    return unwalk;
                }
            } else if (!allowUnexplored && outdoors && ch === ' ' && feat === 0) {
                return unwalk;
            }

            const pObj = (typeof window !== 'undefined' && window.__app && window.__app.lastFrame && window.__app.lastFrame.player) || {};
            const navFly = Boolean(pObj.levitating || pObj.flying);
            const navSwim = navFly || Boolean(pObj.can_swim || pObj.water_walking);
            if (ch === '#' || (!outdoors && ch === '~' && !navFly) || ch === '%' || ch === '*' || (ch === ':' && feat !== 24) || feat === 0 || (feat >= 15 && feat <= 22) || (feat === 23 && !navFly) || (feat === 24 && ch !== ':' && ch !== '.') || (feat === 25 && ch !== '.' && ch !== ',' && ch !== '\'') || (feat === 29 && !navSwim) || feat === 30 || (!outdoors && ((feat === 31 && !navFly) || feat === 32)) || feat === 40 || (feat === 41 && !navFly)) {
                return unwalk;
            }
            const r = String(realm || this.realm || '').toLowerCase();
            if (ch === '^' || feat === 45 || (feat === 46 && r !== 'ryod') || (feat >= 47 && feat <= 49) || feat === 55 || feat === 56) {
                return { walkable: true, cost: 14.0, isClosedDoor: false, isTrap: true, isStore: false };
            }
            if ((feat >= 7 && feat <= 14) || (outdoors && feat >= 32 && feat <= 40) || (ch >= '1' && ch <= '9')) {
                return { walkable: true, cost: 8.0, isClosedDoor: false, isTrap: false, isStore: true };
            }
            if (ch === '+' || feat === 2) {
                return { walkable: true, cost: 1.8, isClosedDoor: true, isTrap: false, isStore: false };
            }
            return { walkable: true, cost: 1.0, isClosedDoor: false, isTrap: false, isStore: false };
        };

        InputProto.computeMinimapPath = function computeMinimapPath(arg1, arg2, arg3, arg4, arg5, arg6) {
            let frame, startX, startY, goalX, goalY, opts;
            if (arg1 && typeof arg1 === 'object' && arg1.map) { frame = arg1; startX = arg2; startY = arg3; goalX = arg4; goalY = arg5; opts = arg6; }
            else if (arg5 && typeof arg5 === 'object' && arg5.map) { startX = arg1; startY = arg2; goalX = arg3; goalY = arg4; frame = arg5; opts = arg6; }
            else { frame = (this.app && this.app.lastFrame) || (typeof window !== 'undefined' && window.__app && window.__app.lastFrame) || null; startX = arg1; startY = arg2; goalX = arg3; goalY = arg4; opts = arg5; }
            if (!frame || !frame.map || !Array.isArray(frame.map.rows)) return [];
            const map = frame.map, realm = String(this.realm || frame.realm || '').toLowerCase(), outdoors = Boolean((frame.player && frame.player.depth === 0) || frame.is_wild_mode);
            const sx = Math.round(Number(startX)), sy = Math.round(Number(startY));
            let gx = Math.round(Number(goalX)), gy = Math.round(Number(goalY));
            if (sx === gx && sy === gy) return [];
            const w = map.w || (map.rows[0] && map.rows[0].g ? map.rows[0].g.length : 80), h = map.h || map.rows.length, keyOf = (x, y) => y * w + x;
            const blockedTiles = opts && opts.blockedTiles ? opts.blockedTiles : null;
            const hazardSet = new Set();
            if (Array.isArray(frame.hazards)) {
                for (let hi = 0; hi < frame.hazards.length; hi++) {
                    const hz = frame.hazards[hi];
                    if (hz && typeof hz.x === 'number' && typeof hz.y === 'number') hazardSet.add(keyOf(hz.x, hz.y));
                }
            }
            const occupiedByCreature = new Set();
            if (Array.isArray(frame.monsters)) {
                for (const m of frame.monsters) {
                    if (m && m.visible !== false && typeof m.x === 'number' && typeof m.y === 'number' && !(m.x === sx && m.y === sy)) {
                        if (m.captive || !(m.isPet || m.pet)) occupiedByCreature.add(keyOf(m.x, m.y));
                    }
                }
            }
            const goalOccupied = occupiedByCreature.has(keyOf(gx, gy));
            if (goalOccupied && !(opts && opts.stopAdjacent)) return [];
            const goalCheck = this._isTileWalkableForNav(map, gx, gy, false, outdoors, realm);
            if (!goalCheck.walkable || goalOccupied || (blockedTiles && blockedTiles.has(`${gx},${gy}`))) {
                const adj = [{ dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: -1 }, { dx: 1, dy: 1 }, { dx: -1, dy: 1 }, { dx: -1, dy: -1 }];
                let bestNeighbor = null, bestDist = Infinity;
                for (const d of adj) {
                    const nx = gx + d.dx, ny = gy + d.dy, nKey = keyOf(nx, ny);
                    if (occupiedByCreature.has(nKey) || hazardSet.has(nKey) || (blockedTiles && blockedTiles.has(`${nx},${ny}`))) continue;
                    const nc = this._isTileWalkableForNav(map, nx, ny, false, outdoors, realm);
                    if (nc.walkable && !nc.isTrap && !nc.isStore) {
                        const dist = Math.hypot(nx - sx, ny - sy);
                        if (dist < bestDist) { bestDist = dist; bestNeighbor = { x: nx, y: ny, check: nc }; }
                    }
                }
                if (!bestNeighbor) return [];
                gx = bestNeighbor.x; gy = bestNeighbor.y;
                if (sx === gx && sy === gy) return [];
            }
            const total = Math.max(1, w * h);
            const octile = (x1, y1, x2, y2) => { const dx = Math.abs(x1 - x2), dy = Math.abs(y1 - y2); return (dx + dy) + (1.41421356 - 2) * Math.min(dx, dy); };
            const gScore = new Float32Array(total).fill(Infinity), cameFrom = new Int32Array(total).fill(-1), closed = new Uint8Array(total), doorMeta = new Uint8Array(total), trapMeta = new Uint8Array(total);
            const startKey = keyOf(sx, sy), goalKey = keyOf(gx, gy);
            gScore[startKey] = 0;
            const heap = [{ k: startKey, x: sx, y: sy, g: 0, f: octile(sx, sy, gx, gy) }];
            const heapPush = (node) => {
                let i = heap.length;
                heap.push(node);
                while (i > 0) {
                    const p = (i - 1) >> 1;
                    if (heap[p].f <= node.f) break;
                    heap[i] = heap[p]; i = p;
                }
                heap[i] = node;
            };
            const heapPop = () => {
                const top = heap[0], last = heap.pop();
                if (heap.length > 0) {
                    let i = 0; const n = heap.length;
                    while (true) {
                        let l = (i << 1) + 1, r = l + 1, best = i;
                        if (l < n && heap[l].f < heap[best].f) best = l;
                        if (r < n && heap[r].f < heap[best].f) best = r;
                        if (best === i) break;
                        heap[i] = heap[best]; i = best;
                    }
                    heap[i] = last;
                }
                return top;
            };
            const dirs = [{ dx: 0, dy: -1, w: 1.0 }, { dx: 1, dy: 0, w: 1.0 }, { dx: 0, dy: 1, w: 1.0 }, { dx: -1, dy: 0, w: 1.0 }, { dx: 1, dy: -1, w: 1.4142 }, { dx: 1, dy: 1, w: 1.4142 }, { dx: -1, dy: 1, w: 1.4142 }, { dx: -1, dy: -1, w: 1.4142 }];
            const allowStoreWalk = ['ryod', 'nethack', 'dcss', 'brogue', 'rogue'].includes(realm);
            let iterations = 0;
            while (heap.length > 0 && iterations++ < 4500) {
                const cur = heapPop(), curKey = cur.k;
                if (curKey === goalKey) {
                    const path = [];
                    for (let k = curKey; cameFrom[k] >= 0; k = cameFrom[k]) {
                        path.push({ x: k % w, y: Math.floor(k / w), isClosedDoor: doorMeta[k] === 1, isTrap: trapMeta[k] === 1 });
                    }
                    return path.reverse();
                }
                if (closed[curKey]) continue;
                closed[curKey] = 1;
                for (let di = 0; di < 8; di++) {
                    const d = dirs[di], nx = cur.x + d.dx, ny = cur.y + d.dy;
                    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                    const nKey = ny * w + nx;
                    if (closed[nKey] || occupiedByCreature.has(nKey)) continue;
                    if (blockedTiles && nKey !== goalKey && blockedTiles.has(`${nx},${ny}`)) continue;
                    if (hazardSet.has(nKey) && nKey !== goalKey) continue;
                    const tileInfo = this._isTileWalkableForNav(map, nx, ny, false, outdoors, realm);
                    if (!tileInfo.walkable || (tileInfo.isTrap && nKey !== goalKey) || (tileInfo.isStore && !allowStoreWalk && nKey !== goalKey)) continue;
                    const diag = this._canStepDiagonally(map, cur.x, cur.y, d.dx, d.dy, outdoors, tileInfo.isClosedDoor, realm);
                    if (!diag.ok) continue;
                    const tentativeG = cur.g + d.w * tileInfo.cost + diag.cornerPenalty;
                    if (tentativeG < gScore[nKey]) {
                        gScore[nKey] = tentativeG; cameFrom[nKey] = curKey;
                        doorMeta[nKey] = tileInfo.isClosedDoor ? 1 : 0;
                        trapMeta[nKey] = tileInfo.isTrap ? 1 : 0;
                        heapPush({ k: nKey, x: nx, y: ny, g: tentativeG, f: tentativeG + octile(nx, ny, gx, gy) });
                    }
                }
            }
            return [];
        };

        InputProto._statusSignatureOf = function _statusSignatureOf(player) {
            if (!player) return '';
            const st = Array.isArray(player.statuses) ? player.statuses.map((s) => `${s.name || ''}:${s.val || 0}`).sort().join('|') : '';
            return `${st}::${player.blind ? 1 : 0}:${player.confused ? 1 : 0}:${player.poisoned ? 1 : 0}:${player.afraid ? 1 : 0}:${player.cut ? 1 : 0}:${player.stun ? 1 : 0}`;
        };

        InputProto._itemSignatureOf = function _itemSignatureOf(frame) {
            const items = (frame && Array.isArray(frame.items)) ? frame.items : ((frame && Array.isArray(frame.objects)) ? frame.objects : []);
            return items.map((it) => `${it.x},${it.y}:${it.name || it.glyph || ''}`).sort().join('|');
        };

        if (!Object.getOwnPropertyDescriptor(InputProto, '_minimapNavPath')) {
            Object.defineProperty(InputProto, '_minimapNavPath', {
                get() {
                    return (this._autoNav && this._autoNav.active && Array.isArray(this._autoNav.path)) ? this._autoNav.path : null;
                },
                configurable: true
            });
        }

        InputProto.canEngageStreetViewNav = function canEngageStreetViewNav(frame = null) {
            const effFrame = frame || (this.app && this.app.lastFrame) || (typeof window !== 'undefined' && window.__app && window.__app.lastFrame) || null;
            if (this.dungeon && this.dungeon.canEngageStreetViewNav !== this._boundDungeonCanEngage) {
                this._boundDungeonCanEngage = (f) => this.canEngageStreetViewNav(f);
                this.dungeon.canEngageStreetViewNav = this._boundDungeonCanEngage;
            }
            if (!effFrame || !effFrame.player || !effFrame.map || effFrame.phase !== 'play' || (effFrame.ui?.overlay || 0) > 0) return false;
            if (!effFrame.ui?.awaiting_command && !effFrame.ui?.more) return false;
            const player = effFrame.player, statuses = Array.isArray(player.statuses) ? player.statuses : [];
            if (statuses.some(s => /blind|confus|paralyz|stun|afraid|hallucinat|盲目|混乱|麻痺|朦朧|恐怖|幻覚/i.test(typeof s === 'string' ? s : (s && s.name ? s.name : '')))) return false;
            const px = player.x, py = player.y;
            if (px === undefined || py === undefined) return false;
            const monsters = Array.isArray(effFrame.monsters) ? effFrame.monsters : [];
            const r = (this.realm || (effFrame && effFrame.realm) || 'angband').toLowerCase(), depth = player.depth || 0;
            for (const m of monsters) {
                if (!m || m.visible === false || m.ml === false || m.captive || m.friendly || m.pet || m.peaceful) continue;
                if (depth === 0 && r !== 'silq') {
                    const isDamaged = (typeof m.hp === 'number' && typeof m.hp_max === 'number' && m.hp < m.hp_max);
                    const hasHostileFlag = Boolean(m.hostile || m.is_hostile || (m.status && /hostile|anger|alert/i.test(m.status)));
                    if (!isDamaged && !hasHostileFlag) continue;
                }
                if (Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= 2) return false;
            }
            return true;
        };

        InputProto._syncExploreButtonUI = function _syncExploreButtonUI(active) {
            if (typeof document === 'undefined') return;
            const btn = document.getElementById('btn-explore');
            if (!btn) return;
            btn.classList.toggle('is-running', Boolean(active));
            btn.classList.toggle('action-suggested', Boolean(active));
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            const lbl = document.getElementById('action-explore-text');
            if (lbl) lbl.textContent = active ? 'Exploring' : 'Explore';
            else btn.textContent = active ? 'Exploring' : 'Explore';
        };

        InputProto._isTileUnexplored = function _isTileUnexplored(map, x, y, outdoors = false) {
            if (!map || !Array.isArray(map.rows)) return false;
            const h = map.h || map.rows.length, w = map.w || (map.rows[0] && map.rows[0].g ? map.rows[0].g.length : 0);
            if (y < 0 || y >= h || x < 0 || x >= w) return false;
            const row = map.rows[y];
            if (!row) return false;
            const gCh = (row.g && x < row.g.length) ? row.g[x] : ' ';
            const tCh = (row.t && x < row.t.length) ? row.t[x] : '';
            const ch = (tCh && tCh !== ' ') ? tCh : gCh;
            const feat = this.getFeatAt ? this.getFeatAt(map, x, y) : 0;
            const flagStr = row.l || row.v;
            if (!outdoors && flagStr && x * (flagStr.length >= w * 2 ? 2 : 1) < flagStr.length) {
                return (this._readMapFlag(flagStr, x, w) & 0x3) === 0;
            }
            return ch === ' ' && feat === 0;
        };

        InputProto._exploredFloorKey = function _exploredFloorKey(frame) {
            const r = String((frame && frame.realm) || this.realm || 'angband').toLowerCase();
            const d = Number((frame && frame.player && frame.player.depth) || 0);
            const row0 = frame && frame.map && Array.isArray(frame.map.rows) && frame.map.rows[0] ? frame.map.rows[0] : null;
            const seed = (row0 && (row0.f || row0.g) ? String(row0.f || row0.g).slice(0, 16) : '');
            return `${r}:${d}:${seed}`;
        };

        InputProto._getIgnoredItemSet = function _getIgnoredItemSet(frame) {
            if (!this._exploredIgnoredItems) this._exploredIgnoredItems = new Map();
            const k = this._exploredFloorKey(frame);
            let set = this._exploredIgnoredItems.get(k);
            if (!set) {
                if (this._exploredIgnoredItems.size >= 6) {
                    const first = this._exploredIgnoredItems.keys().next().value;
                    if (first !== undefined) this._exploredIgnoredItems.delete(first);
                }
                set = new Set();
                this._exploredIgnoredItems.set(k, set);
            }
            return set;
        };

        InputProto.findNextAutoExploreGoal = function findNextAutoExploreGoal(frame, visitedGoals = null, opts = null) {
            if (!frame || !frame.player || !frame.map || !Array.isArray(frame.map.rows)) return null;
            const map = frame.map, px = frame.player.x, py = frame.player.y;
            const realm = String(this.realm || frame.realm || '').toLowerCase();
            const outdoors = Boolean((frame.player.depth === 0) || frame.is_wild_mode);
            const h = map.h || map.rows.length, w = map.w || (map.rows[0] && map.rows[0].g ? map.rows[0].g.length : 80);
            const total = w * h;
            const dirs = [[0,-1,1.0],[1,0,1.0],[0,1,1.0],[-1,0,1.0],[1,-1,1.4142],[1,1,1.4142],[-1,1,1.4142],[-1,-1,1.4142]];
            const seen = visitedGoals || new Set();
            const blockedTiles = opts && opts.blockedTiles ? opts.blockedTiles : null;
            const ignoredItems = opts && opts.ignoredItems ? opts.ignoredItems : null;
            const lastDx = (opts && Number.isFinite(opts.lastDx)) ? opts.lastDx : 0;
            const lastDy = (opts && Number.isFinite(opts.lastDy)) ? opts.lastDy : 0;

            const hazardSet = new Set();
            if (Array.isArray(frame.hazards)) {
                for (const hz of frame.hazards) {
                    if (hz && typeof hz.x === 'number' && typeof hz.y === 'number') hazardSet.add(hz.y * w + hz.x);
                }
            }
            const lockedDoorSet = new Set();
            if (Array.isArray(map.door_states)) {
                for (const ds of map.door_states) {
                    if (ds && ds.s === 'locked' && typeof ds.x === 'number' && typeof ds.y === 'number') lockedDoorSet.add(ds.y * w + ds.x);
                }
            }
            const occupied = new Uint8Array(total);
            if (Array.isArray(frame.monsters)) {
                for (const m of frame.monsters) {
                    if (m && m.visible !== false && typeof m.x === 'number' && typeof m.y === 'number' && !(m.x === px && m.y === py) && (m.captive || !(m.isPet || m.pet))) {
                        const idx = m.y * w + m.x;
                        if (idx >= 0 && idx < total) occupied[idx] = 1;
                    }
                }
            }

            // # ROOT-CAUSE: Weighted min-heap Dijkstra with corner-squeeze blocking, momentum, and frontier info-gain scoring
            const bestG = new Float32Array(total).fill(Infinity);
            const settled = new Uint8Array(total), parent = new Int32Array(total).fill(-1), isDoor = new Uint8Array(total);
            const startIdx = py * w + px;
            if (startIdx < 0 || startIdx >= total) return null;
            bestG[startIdx] = 0;
            const heap = [{ idx: startIdx, g: 0, prevDir: -1, fDir: -1 }];
            const heapPush = (node) => {
                let i = heap.length;
                heap.push(node);
                while (i > 0) {
                    const p = (i - 1) >> 1;
                    if (heap[p].g <= node.g) break;
                    heap[i] = heap[p]; i = p;
                }
                heap[i] = node;
            };
            const heapPop = () => {
                const top = heap[0], last = heap.pop();
                if (heap.length > 0) {
                    let i = 0; const n = heap.length;
                    while (true) {
                        let l = (i << 1) + 1, r = l + 1, best = i;
                        if (l < n && heap[l].g < heap[best].g) best = l;
                        if (r < n && heap[r].g < heap[best].g) best = r;
                        if (best === i) break;
                        heap[i] = heap[best]; i = best;
                    }
                    heap[i] = last;
                }
                return top;
            };
            const reconstruct = (goalIdx) => {
                const path = [];
                for (let k = goalIdx; k >= 0 && k !== startIdx; k = parent[k]) {
                    path.push({ x: k % w, y: Math.floor(k / w), isClosedDoor: isDoor[k] === 1, isTrap: false });
                }
                return path.reverse();
            };

            let stairsIdx = -1, bestFrontierIdx = -1, bestFrontierCost = Infinity, bestFrontierScore = Infinity, bestFrontierReason = 'frontier';
            while (heap.length > 0) {
                const cur = heapPop(), curIdx = cur.idx;
                if (settled[curIdx]) continue;
                settled[curIdx] = 1;
                if (bestFrontierIdx >= 0 && cur.g > Math.max(10.5, bestFrontierCost + 5.5)) break;

                const cx = curIdx % w, cy = Math.floor(curIdx / w), isStart = (curIdx === startIdx);
                const row = map.rows[cy];
                const tCh = (row && row.t && cx < row.t.length) ? row.t[cx] : ((row && row.g && cx < row.g.length) ? row.g[cx] : ' ');
                const tile = isStart ? { walkable: true, isClosedDoor: false, isTrap: false, isStore: false } : this._isTileWalkableForNav(map, cx, cy, false, outdoors, realm);

                if (!isStart && !seen.has(`${cx},${cy}`) && !tile.isTrap && !tile.isStore) {
                    let unexpCount = 0;
                    for (let i = 0; i < 8; i++) {
                        if (this._isTileUnexplored(map, cx + dirs[i][0], cy + dirs[i][1], outdoors)) unexpCount++;
                    }
                    if (unexpCount > 0 || tCh === '_' || tCh === '{') {
                        if (bestFrontierIdx < 0) bestFrontierCost = cur.g;
                        const hBonus = (cur.fDir >= 0 && (lastDx || lastDy) && dirs[cur.fDir][0] === lastDx && dirs[cur.fDir][1] === lastDy) ? 0.55 : 0;
                        const score = cur.g - Math.min(4, unexpCount) * 0.45 + (tile.isClosedDoor ? 1.2 : 0) - hBonus;
                        if (score < bestFrontierScore) {
                            bestFrontierScore = score;
                            bestFrontierIdx = curIdx;
                            bestFrontierReason = (unexpCount === 0 && (tCh === '_' || tCh === '{')) ? 'poi' : 'frontier';
                        }
                    }
                    if (stairsIdx < 0 && tCh === '>') stairsIdx = curIdx;
                }
                if (tile.isClosedDoor && !isStart) continue;

                for (let i = 0; i < 8; i++) {
                    const dx = dirs[i][0], dy = dirs[i][1], nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                    const nIdx = ny * w + nx;
                    if (settled[nIdx] || occupied[nIdx] || hazardSet.has(nIdx)) continue;
                    if (blockedTiles && blockedTiles.has(`${nx},${ny}`)) continue;
                    const nt = this._isTileWalkableForNav(map, nx, ny, false, outdoors, realm);
                    if (!nt.walkable || nt.isTrap) continue;
                    const diag = this._canStepDiagonally(map, cx, cy, dx, dy, outdoors, nt.isClosedDoor, realm);
                    if (!diag.ok) continue;
                    const turnCost = (cur.prevDir >= 0 && cur.prevDir !== i) ? 0.18 : 0;
                    const doorCost = nt.isClosedDoor ? (lockedDoorSet.has(nIdx) ? 12.0 : 1.8) : 0;
                    const nextG = cur.g + dirs[i][2] + diag.cornerPenalty + turnCost + doorCost;
                    if (nextG < bestG[nIdx]) {
                        bestG[nIdx] = nextG; parent[nIdx] = curIdx; isDoor[nIdx] = nt.isClosedDoor ? 1 : 0;
                        heapPush({ idx: nIdx, g: nextG, prevDir: i, fDir: cur.fDir >= 0 ? cur.fDir : i });
                    }
                }
            }

            const items = Array.isArray(frame.items) ? frame.items : (Array.isArray(frame.objects) ? frame.objects : []);
            let bestItemIdx = -1, bestItemDist = Infinity, bestItemReason = 'item';
            for (const it of items) {
                if (!it || typeof it.x !== 'number' || typeof it.y !== 'number' || (it.x === px && it.y === py)) continue;
                const key = `${it.x},${it.y}`;
                if (seen.has(key) || (ignoredItems && ignoredItems.has(key)) || (blockedTiles && blockedTiles.has(key))) continue;
                const idx = it.y * w + it.x;
                if (idx >= 0 && idx < total && settled[idx] && !hazardSet.has(idx) && bestG[idx] < bestItemDist) {
                    const itTile = this._isTileWalkableForNav(map, it.x, it.y, false, outdoors, realm);
                    if (!itTile.isTrap) { bestItemDist = bestG[idx]; bestItemIdx = idx; bestItemReason = 'item'; }
                }
            }
            if (Array.isArray(frame.monsters)) {
                for (const m of frame.monsters) {
                    if (!m || !m.captive || seen.has(`${m.x},${m.y}`)) continue;
                    for (const [dx, dy] of dirs) {
                        const ax = m.x + dx, ay = m.y + dy, idx = ay * w + ax, key = `${ax},${ay}`;
                        if (ax >= 0 && ax < w && ay >= 0 && ay < h && settled[idx] && !seen.has(key) && !(blockedTiles && blockedTiles.has(key)) && bestG[idx] < bestItemDist) {
                            bestItemDist = bestG[idx]; bestItemIdx = idx; bestItemReason = 'captive';
                        }
                    }
                }
            }
            if (bestItemIdx >= 0 && (bestFrontierIdx < 0 || bestItemDist <= 10 || bestItemDist <= bestFrontierCost + 4)) {
                return { x: bestItemIdx % w, y: Math.floor(bestItemIdx / w), path: reconstruct(bestItemIdx), reason: bestItemReason };
            }
            if (bestFrontierIdx >= 0) return { x: bestFrontierIdx % w, y: Math.floor(bestFrontierIdx / w), path: reconstruct(bestFrontierIdx), reason: bestFrontierReason };
            if (bestItemIdx >= 0) return { x: bestItemIdx % w, y: Math.floor(bestItemIdx / w), path: reconstruct(bestItemIdx), reason: bestItemReason };
            if (stairsIdx >= 0) return { x: stairsIdx % w, y: Math.floor(stairsIdx / w), path: reconstruct(stairsIdx), reason: 'stairs' };
            return null;
        };

        InputProto.toggleAutoExplore = function toggleAutoExplore(frameOverride = null) {
            const winApp = (typeof window !== 'undefined' && window.__app) ? window.__app : null;
            const hud = (this.app && this.app.hud) || (winApp && winApp.hud);
            if (this.isAutoNavigating()) {
                this.stopMinimapAutoNav('Auto-Explore paused');
                return false;
            }
            const frame = frameOverride || (this.app && this.app.lastFrame) || (winApp && winApp.lastFrame) || null;
            if (!frame || !frame.player || !frame.map) return false;
            const hostile = Array.isArray(frame.monsters) ? frame.monsters.find(m => m && m.visible !== false && (this.isHostileMonster ? this.isHostileMonster(m, frame) : (!m.captive && !m.friendly && !m.pet && !m.peaceful && m.hostile !== false))) : null;
            if (hostile && (frame.player.depth || 0) > 0) {
                if (hud && typeof hud.showToast === 'function') hud.showToast(`Cannot Auto-Explore: ${hostile.name || 'hostile creature'} nearby!`);
                return false;
            }
            const ignoredItems = this._getIgnoredItemSet(frame);
            const items = Array.isArray(frame.items) ? frame.items : (Array.isArray(frame.objects) ? frame.objects : []);
            if (items.some((it) => it && it.x === frame.player.x && it.y === frame.player.y)) {
                ignoredItems.add(`${frame.player.x},${frame.player.y}`);
            }
            const visitedGoals = new Set([`${frame.player.x},${frame.player.y}`]);
            const blockedTiles = new Set();
            const nextGoal = this.findNextAutoExploreGoal(frame, visitedGoals, { blockedTiles, ignoredItems });
            if (!nextGoal) {
                if (hud && typeof hud.showToast === 'function') hud.showToast('Floor is already fully explored!');
                return false;
            }
            const started = this.startMinimapAutoNav(nextGoal.x, nextGoal.y, frame, {
                isExplore: true, visitedGoals, blockedTiles, ignoredItems,
                precomputedPath: nextGoal.path, goalReason: nextGoal.reason
            });
            if (started && hud && typeof hud.showToast === 'function') hud.showToast('Auto-Explore engaged [Alt+E or any key to stop]');
            return started;
        };

        InputProto.startAutoExplore = function startAutoExplore(frameOverride = null) {
            return this.isAutoNavigating() ? true : this.toggleAutoExplore(frameOverride);
        };

        InputProto.startMinimapAutoNav = function startMinimapAutoNav(goalX, goalY, frameOverride = null, opts = null) {
            const winApp = (typeof window !== 'undefined' && window.__app) ? window.__app : null;
            const frame = frameOverride || (this.app && this.app.lastFrame) || (winApp && winApp.lastFrame) || null;
            if (!frame || !frame.player || !frame.map) return false;
            const px = frame.player.x, py = frame.player.y;
            const rxGoal = Math.round(Number(goalX)), ryGoal = Math.round(Number(goalY));

            if (this.isAutoNavigating()) {
                const curGoalX = this._autoNav.goalX, curGoalY = this._autoNav.goalY;
                if ((rxGoal === px && ryGoal === py) || (rxGoal === curGoalX && ryGoal === curGoalY)) {
                    this.stopMinimapAutoNav('Cancelled');
                    return false;
                }
                this.stopMinimapAutoNav('');
            }

            const stopAdjacent = Boolean(opts && opts.stopAdjacent);
            const pickupOnArrival = Boolean(opts && opts.pickupOnArrival);
            const blockedTiles = (opts && opts.blockedTiles) ? opts.blockedTiles : new Set();
            const path = (opts && Array.isArray(opts.precomputedPath) && opts.precomputedPath.length > 0)
                ? opts.precomputedPath
                : this.computeMinimapPath(frame, px, py, rxGoal, ryGoal, { stopAdjacent, blockedTiles });
            const hud = (this.app && this.app.hud) || (winApp && winApp.hud);
            if (!path || path.length === 0) {
                if (Math.abs(rxGoal - px) <= 1 && Math.abs(ryGoal - py) <= 1 && (rxGoal !== px || ryGoal !== py)) {
                    const wk = this.getWorldDirectionKey(rxGoal - px, ryGoal - py);
                    if (wk) { this.sendMovementKey(wk); return true; }
                }
                if (this.audio && typeof this.audio.playWallBump === 'function') this.audio.playWallBump(0.45);
                if (hud && typeof hud.showToast === 'function') hud.showToast(`No clear explored route to (${rxGoal}, ${ryGoal})`);
                return false;
            }

            const isHostile = (m) => m && m.visible !== false && (this.isHostileMonster ? this.isHostileMonster(m, frame) : (!m.captive && !m.friendly && !m.pet && !m.peaceful && m.hostile !== false));
            const visibleMonsters = Array.isArray(frame.monsters) ? frame.monsters.filter(isHostile) : [];
            const baselineMonsterKeys = new Set(visibleMonsters.map((m) => `${m.name || m.race || ''}|${m.glyph || ''}`));
            const hadAdjacentMonsterAtStart = visibleMonsters.some((m) => Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= 1);
            const isExplore = Boolean(opts && opts.isExplore);

            this._autoNav = {
                active: true, isExplore, stopAdjacent, pickupOnArrival,
                goalReason: (opts && opts.goalReason) || 'frontier',
                visitedGoals: (opts && opts.visitedGoals) ? opts.visitedGoals : new Set([`${px},${py}`]),
                blockedTiles,
                ignoredItems: (opts && opts.ignoredItems) ? opts.ignoredItems : (isExplore ? this._getIgnoredItemSet(frame) : new Set()),
                goalX: path[path.length - 1].x, goalY: path[path.length - 1].y, path: path.slice(),
                lastHp: Number(frame.player.hp ?? 0), startStatusesSig: this._statusSignatureOf(frame.player),
                baselineItemSig: this._itemSignatureOf(frame), baselineMonsterCount: visibleMonsters.length,
                baselineMonsterKeys, hadAdjacentMonsterAtStart, startDepth: frame.player.depth,
                lastPlayerX: px, lastPlayerY: py, lastDx: 0, lastDy: 0, consecutiveFails: 0,
                expectedX: null, expectedY: null, openingDoorAt: null, stepTimer: null
            };
            this._syncExploreButtonUI(isExplore);

            if (hud && typeof hud.updateMinimap === 'function') { hud._lastMinimapSig = ''; hud.updateMinimap(frame); }
            const term = this.terminal || (this.app && this.app.terminal) || (winApp && winApp.terminal);
            if (term && typeof term.render === 'function' && frame && frame.term) term.render(frame.term);

            this.stepMinimapAutoNav(frame, true);
            return true;
        };

        InputProto.stopMinimapAutoNav = function stopMinimapAutoNav(reason = '') {
            if (!this._autoNav || !this._autoNav.active) return;
            const wasExplore = Boolean(this._autoNav.isExplore);
            if (this._autoNav.stepTimer) clearTimeout(this._autoNav.stepTimer);
            this._autoNav.active = false;
            this._autoNav.path = [];
            this._autoNav = null;
            this._syncExploreButtonUI(false);

            const winApp = (typeof window !== 'undefined' && window.__app) ? window.__app : null;
            const hud = (this.app && this.app.hud) || (winApp && winApp.hud);
            const frame = (this.app && this.app.lastFrame) || (winApp && winApp.lastFrame) || null;
            if (hud && frame && typeof hud.updateMinimap === 'function') { hud._lastMinimapSig = ''; hud.updateMinimap(frame); }
            const term = this.terminal || (this.app && this.app.terminal) || (winApp && winApp.terminal);
            if (term && typeof term.render === 'function' && frame && frame.term) term.render(frame.term);
            if (reason && reason !== 'Reached destination' && reason !== 'Cancelled' && hud && typeof hud.showToast === 'function') {
                hud.showToast(`${wasExplore ? 'Auto-Explore' : 'Auto-travel'} stopped: ${reason}`);
            }
        };

        InputProto.stepMinimapAutoNav = function stepMinimapAutoNav(frame, isInitial = false) {
            if (!this._autoNav || !this._autoNav.active || !frame || !frame.player) return;
            const nav = this._autoNav, player = frame.player, px = player.x, py = player.y, ui = frame.ui || {};
            const realm = String(this.realm || frame.realm || '').toLowerCase();
            if (nav.visitedGoals) nav.visitedGoals.add(`${px},${py}`);

            if (frame.phase !== 'play' || (ui.overlay || 0) > 0 || ui.awaiting_command === false) {
                this.stopMinimapAutoNav('Prompt requires attention'); return;
            }
            if (ui.more) {
                if (isInitial && this.network && typeof this.network.sendKey === 'function') {
                    this.network.sendKey('space');
                    if (nav.stepTimer) clearTimeout(nav.stepTimer);
                    nav.stepTimer = setTimeout(() => {
                        const winApp = (typeof window !== 'undefined' && window.__app) ? window.__app : null;
                        this.stepMinimapAutoNav((this.app && this.app.lastFrame) || (winApp && winApp.lastFrame) || frame, true);
                    }, 48);
                    return;
                }
                this.stopMinimapAutoNav('Prompt requires attention'); return;
            }
            if (player.depth !== nav.startDepth) { this.stopMinimapAutoNav('Entered new level'); return; }

            const curHp = Number(player.hp ?? 0);
            if (curHp < nav.lastHp) { this.stopMinimapAutoNav('Took damage!'); return; }
            nav.lastHp = curHp;

            if (this._statusSignatureOf(player) !== nav.startStatusesSig) {
                this.stopMinimapAutoNav('Status condition changed!'); return;
            }

            const isHostile = (m) => m && m.visible !== false && (this.isHostileMonster ? this.isHostileMonster(m, frame) : (!m.captive && !m.friendly && !m.pet && !m.peaceful && m.hostile !== false));
            const visibleMonsters = Array.isArray(frame.monsters) ? frame.monsters.filter(isHostile) : [];
            if (!isInitial && visibleMonsters.length > 0) {
                const isDungeon = (player.depth || 0) > 0;
                const newlySpotted = visibleMonsters.find((m) => !nav.baselineMonsterKeys || !nav.baselineMonsterKeys.has(`${m.name || ''}|${m.glyph || ''}`));
                const countIncreased = visibleMonsters.length > (nav.baselineMonsterCount || 0);
                const adjacentMon = visibleMonsters.find((m) => Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= 1);
                if (isDungeon && (newlySpotted || countIncreased || (adjacentMon && !nav.hadAdjacentMonsterAtStart) || nav.isExplore)) {
                    const targetMon = newlySpotted || adjacentMon || visibleMonsters[0];
                    this.stopMinimapAutoNav(`Spotted ${targetMon.name || 'a hostile creature'}!`); return;
                }
            }

            const items = Array.isArray(frame.items) ? frame.items : (Array.isArray(frame.objects) ? frame.objects : []);
            const curItemSig = this._itemSignatureOf(frame);
            const atGoalWithPickup = Boolean(nav.pickupOnArrival && px === nav.goalX && py === nav.goalY);
            const steppedOnItem = !isInitial && !atGoalWithPickup && items.some((it) => it && it.x === px && it.y === py) && !(nav.ignoredItems && nav.ignoredItems.has(`${px},${py}`));
            if (steppedOnItem || (!isInitial && !nav.isExplore && !nav.pickupOnArrival && curItemSig !== nav.baselineItemSig && items.length > 0)) {
                if (steppedOnItem && nav.isExplore && nav.ignoredItems) nav.ignoredItems.add(`${px},${py}`);
                this.stopMinimapAutoNav('Discovered an item!'); return;
            }

            const outdoors = Boolean((player.depth === 0) || frame.is_wild_mode);
            if (!isInitial) {
                if (nav.openingDoorAt) {
                    const doorAt = nav.openingDoorAt;
                    const doorTile = this._isTileWalkableForNav(frame.map, doorAt.x, doorAt.y, false, outdoors, realm);
                    nav.openingDoorAt = null;
                    if (doorTile.isClosedDoor) {
                        if (nav.isExplore && nav.blockedTiles) {
                            nav.blockedTiles.add(`${doorAt.x},${doorAt.y}`);
                            nav.consecutiveFails = (nav.consecutiveFails || 0) + 1;
                            if (nav.consecutiveFails >= 4) { this.stopMinimapAutoNav('Doors locked or blocked'); return; }
                            nav.path = [];
                        } else {
                            this.stopMinimapAutoNav('Door is locked or blocked'); return;
                        }
                    } else {
                        nav.consecutiveFails = 0;
                    }
                } else if (nav.expectedX !== null && nav.expectedY !== null) {
                    if (px === nav.expectedX && py === nav.expectedY) {
                        nav.path.shift();
                        nav.consecutiveFails = 0;
                        nav.lastDx = px - (nav.lastPlayerX ?? px);
                        nav.lastDy = py - (nav.lastPlayerY ?? py);
                        nav.lastPlayerX = px;
                        nav.lastPlayerY = py;
                    } else if (nav.isExplore) {
                        if (nav.blockedTiles) nav.blockedTiles.add(`${nav.expectedX},${nav.expectedY}`);
                        nav.consecutiveFails = (nav.consecutiveFails || 0) + 1;
                        if (nav.consecutiveFails >= 3) { this.stopMinimapAutoNav('Route blocked'); return; }
                        nav.path = [];
                    } else {
                        this.stopMinimapAutoNav('Path blocked'); return;
                    }
                }
            }

            // # ROOT-CAUSE: Mid-path frontier retargeting when torchlight reveals current frontier before reaching it
            if (nav.isExplore && !isInitial && nav.path.length > 0 && nav.goalReason === 'frontier' && (px !== nav.goalX || py !== nav.goalY)) {
                let goalHasUnexp = false;
                for (let oy = -1; oy <= 1 && !goalHasUnexp; oy++) {
                    for (let ox = -1; ox <= 1; ox++) {
                        if ((ox || oy) && this._isTileUnexplored(frame.map, nav.goalX + ox, nav.goalY + oy, outdoors)) { goalHasUnexp = true; break; }
                    }
                }
                if (!goalHasUnexp) {
                    nav.visitedGoals.add(`${nav.goalX},${nav.goalY}`);
                    nav.path = [];
                }
            }

            if (nav.stopAdjacent && Math.max(Math.abs(nav.goalX - px), Math.abs(nav.goalY - py)) <= 1) {
                this.stopMinimapAutoNav('Reached target'); return;
            }
            if ((px === nav.goalX && py === nav.goalY) || nav.path.length === 0) {
                if (nav.isExplore) {
                    if (nav.visitedGoals && px === nav.goalX && py === nav.goalY) nav.visitedGoals.add(`${nav.goalX},${nav.goalY}`);
                    const nextGoal = this.findNextAutoExploreGoal(frame, nav.visitedGoals, nav);
                    if (nextGoal && nextGoal.path && nextGoal.path.length > 0) {
                        nav.goalX = nextGoal.x; nav.goalY = nextGoal.y; nav.path = nextGoal.path.slice();
                        nav.goalReason = nextGoal.reason || 'frontier';
                        nav.expectedX = null; nav.expectedY = null;
                    } else {
                        const row = frame.map && frame.map.rows && frame.map.rows[py];
                        const onStairs = row && ((row.t && row.t[px] === '>') || (row.g && row.g[px] === '>'));
                        this.stopMinimapAutoNav(onStairs ? 'Floor explored — ready at stairs [>]' : 'Floor fully explored!');
                        return;
                    }
                } else {
                    const shouldPickup = Boolean(nav.pickupOnArrival && px === nav.goalX && py === nav.goalY && items.some((it) => it && it.x === px && it.y === py));
                    this.stopMinimapAutoNav('Reached destination');
                    if (shouldPickup && this.network && typeof this.network.sendKey === 'function') {
                        const winApp = (typeof window !== 'undefined' && window.__app) ? window.__app : null;
                        const rk = String((this.app && typeof this.app.getActiveRealm === 'function' ? this.app.getActiveRealm() : '') || (winApp && typeof winApp.getActiveRealm === 'function' ? winApp.getActiveRealm() : '') || frame.realm || 'angband').toLowerCase();
                        const fb = (rk === 'nethack' || rk === 'rogue') ? ',' : 'g';
                        const pKey = (typeof RealmKeys !== 'undefined' && typeof RealmKeys.realmKey === 'function') ? (RealmKeys.realmKey('pickup', rk) || fb) : fb;
                        this.network.sendKey(pKey);
                    }
                    return;
                }
            }

            let nextStep = nav.path[0];
            if ((nav.blockedTiles && nav.blockedTiles.has(`${nextStep.x},${nextStep.y}`)) || (Array.isArray(frame.monsters) && frame.monsters.some((m) => m && m.visible !== false && m.x === nextStep.x && m.y === nextStep.y && (m.captive || !(m.isPet || m.pet))))) {
                const detour = this.computeMinimapPath(frame, px, py, nav.goalX, nav.goalY, { blockedTiles: nav.blockedTiles });
                if (!detour || detour.length === 0) { this.stopMinimapAutoNav('Path blocked'); return; }
                nav.path = detour; nextStep = nav.path[0];
            }

            const dx = nextStep.x - px, dy = nextStep.y - py;
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (dx === 0 && dy === 0)) {
                this.stopMinimapAutoNav('Route diverged'); return;
            }
            const worldKey = this.getWorldDirectionKey(dx, dy);
            if (!worldKey) { this.stopMinimapAutoNav('Invalid step direction'); return; }

            if (this.dungeon && !this.inTerminal) {
                const look = nav.path[Math.min(2, nav.path.length - 1)] || nextStep;
                const lx = look.x - px, ly = look.y - py;
                if (typeof this.dungeon.orientCameraTowardStep === 'function') {
                    this.dungeon.orientCameraTowardStep(dx, dy, lx, ly);
                } else if (lx !== 0 || ly !== 0) {
                    const targetYaw = Math.atan2(-lx, -ly);
                    if (typeof this.dungeon.setCameraYaw === 'function') this.dungeon.setCameraYaw(targetYaw);
                    else if (typeof this.dungeon.cameraYaw === 'number') this.dungeon.cameraYaw = targetYaw;
                }
            }

            if (nav.stepTimer) clearTimeout(nav.stepTimer);
            const dispatchStep = () => {
                if (!this._autoNav || !this._autoNav.active) return;
                const liveTile = this._isTileWalkableForNav(frame.map, nextStep.x, nextStep.y, false, outdoors, realm);
                if (liveTile.isClosedDoor) {
                    nav.openingDoorAt = { x: nextStep.x, y: nextStep.y };
                    nav.expectedX = px; nav.expectedY = py;
                } else {
                    nav.expectedX = nextStep.x; nav.expectedY = nextStep.y;
                }
                if (this.network) this.network.sendKey(worldKey);
                else if (typeof this.sendMovementKey === 'function') this.sendMovementKey(worldKey);
            };
            const hasCustomDelay = (typeof window !== 'undefined' && Number.isFinite(window.__yasdAutoNavDelayMs));
            const paceDelay = hasCustomDelay ? Math.max(0, window.__yasdAutoNavDelayMs) : (nav.isExplore && !isInitial && this.dungeon && !this.inTerminal ? 75 : 0);
            if (isInitial) {
                dispatchStep();
            } else if (paceDelay === 0) {
                if (typeof queueMicrotask === 'function') queueMicrotask(dispatchStep);
                else nav.stepTimer = setTimeout(dispatchStep, 0);
            } else {
                nav.stepTimer = setTimeout(dispatchStep, paceDelay);
            }
        };

        InputProto._queueMove = function _queueMove(moveKey) {
            if (!moveKey) return;
            const lf = (this.app && this.app.lastFrame) || (typeof window !== 'undefined' && window.__app && window.__app.lastFrame) || null;
            this._bufferedMove = {
                key: moveKey,
                hp: (lf && lf.player && lf.player.hp !== undefined) ? Number(lf.player.hp) : undefined,
                depth: lf && lf.player ? lf.player.depth : undefined,
                ts: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
            };
        };

        InputProto._clearBufferedMove = function _clearBufferedMove() {
            this._bufferedMove = null;
        };

        InputProto._flushBufferedMove = function _flushBufferedMove(frame) {
            const buf = this._bufferedMove;
            if (!buf || !frame || !frame.player) return;
            this._bufferedMove = null;
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            const ui = frame.ui || {};
            if (frame.phase !== 'play' || ui.more || (ui.overlay || 0) > 0 || !ui.awaiting_command) return;
            if (buf.hp !== undefined && Number(frame.player.hp ?? 0) < buf.hp) return;
            if (buf.depth !== undefined && frame.player.depth !== buf.depth) return;
            if ((now - buf.ts) > 320 || (this._inFlightMoves || 0) >= 2) return;
            this.sendMovementKey(buf.key);
        };

        InputProto.targetTileDirect = function targetTileDirect(tx, ty) {
            if (this.network && typeof this.network.sendTargetXY === 'function') {
                return this.network.sendTargetXY(tx, ty);
            }
            return false;
        };
    }

    root.InputAutoNav = { attach: attachAutoNav };
    if (root.InputController) {
        attachAutoNav(root.InputController);
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { attach: attachAutoNav };
    }
})(typeof window !== 'undefined' ? window : globalThis);
