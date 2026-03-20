/**
 * tradeStore.js — server-side persistent store for trades and strategies.
 *
 * Trades are cached from Schwab API into data/trades.json so that:
 *   - We have history beyond what one API call returns
 *   - We can attach metadata (strategy IDs, tags, rollover links)
 *   - We can compute P&L over arbitrary date ranges offline
 *
 * Strategies are stored in data/strategies.json and reference trades
 * by their stable Schwab activityId.  They also hold the current open
 * position symbols so the positions page can render them without needing
 * to re-fetch from Schwab.
 */

import fs   from 'fs';
import path from 'path';
import { enrichTimestamp, enrichEventCalendar } from './metadataEnricher.js';

// ── paths ──────────────────────────────────────────────────────────────────
const DATA_DIR       = path.join(process.cwd(), 'data');
const TRADES_FILE    = path.join(DATA_DIR, 'trades.json');
const STRATEGIES_FILE= path.join(DATA_DIR, 'strategies.json');

// ── low-level helpers ──────────────────────────────────────────────────────
function ensureDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(file, fallback) {
    try {
        if (!fs.existsSync(file)) return fallback;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { return fallback; }
}

function writeJson(file, data) {
    ensureDir();
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

// ── TRADES ─────────────────────────────────────────────────────────────────

const TRADES_DEFAULT = { lastSyncAt: null, accountHash: null, oldestFetched: null, trades: [] };

export function readTrades() {
    return readJson(TRADES_FILE, TRADES_DEFAULT);
}

/** Clear the entire trade store — used before a force re-sync. */
export function clearTrades() {
    writeJson(TRADES_FILE, TRADES_DEFAULT);
}

/**
 * Derive instruction from Schwab transfer item fields.
 *
 * Schwab Trader API v1 uses `positionEffect` ("OPENING" / "CLOSING") + `amount` sign
 * instead of the old TDA `instruction` field (BUY_TO_OPEN, SELL_TO_CLOSE, etc).
 *
 * Mapping:
 *   OPENING  + amount > 0 → BUY_TO_OPEN  (long entry)
 *   OPENING  + amount < 0 → SELL_TO_OPEN (short entry — selling premium)
 *   CLOSING  + amount > 0 → BUY_TO_CLOSE (covering a short)
 *   CLOSING  + amount < 0 → SELL_TO_CLOSE (selling out a long)
 *
 * Falls back to raw `instruction` field if present (TDA compat),
 * then to amount sign heuristic (BUY / SELL) as last resort.
 */
function deriveInstruction(item) {
    // 1) Try the old-style instruction field first (TDA backwards compat)
    const rawInstr = (item.instruction || '').toUpperCase().trim();
    if (rawInstr && rawInstr !== 'NONE') return rawInstr;

    // 2) Derive from positionEffect + amount sign (Schwab Trader API v1)
    const effect = (item.positionEffect || '').toUpperCase().trim();
    const amt    = item.amount || 0;

    if (effect === 'OPENING') {
        return amt >= 0 ? 'BUY_TO_OPEN' : 'SELL_TO_OPEN';
    }
    if (effect === 'CLOSING') {
        return amt >= 0 ? 'BUY_TO_CLOSE' : 'SELL_TO_CLOSE';
    }

    // 3) Fallback: plain BUY / SELL from amount sign
    return amt >= 0 ? 'BUY' : 'SELL';
}

/**
 * Merge new Schwab transactions into the local store.
 * Deduplicates by trade id (Schwab activityId or transactionId).
 * Normalises each Schwab transaction into our internal shape.
 * Returns { added, total } counts.
 */
export function syncTrades(schwabTransactions, accountHash) {
    const store = readTrades();
    const existingIds = new Set(store.trades.map(t => t.id));

    let added = 0;
    for (const tx of schwabTransactions) {
        const id = String(tx.activityId || tx.transactionId || '');
        if (!id || existingIds.has(id)) continue;

        const legs = (tx.transferItems || [])
            .filter(it => it.amount && it.price)
            .map(it => ({
                instruction:      deriveInstruction(it),
                amount:           it.amount,
                price:            it.price,
                cost:             it.cost || 0,
                positionEffect:   (it.positionEffect || '').toUpperCase(),
                symbol:           it.instrument?.symbol || '',
                assetType:        it.instrument?.assetType || 'EQUITY',
                underlyingSymbol: it.instrument?.underlyingSymbol || it.instrument?.symbol || '',
                description:      it.instrument?.description || '',
            }));

        const tradeDate = tx.tradeDate || tx.transactionDate || '';
        const dateStr   = tradeDate.split('T')[0];

        // Timestamp + event enrichment (zero API calls — safe to run sync)
        const tsEnrich    = dateStr ? enrichTimestamp(dateStr, tradeDate)    : {};
        const eventEnrich = dateStr ? enrichEventCalendar(dateStr)           : {};

        store.trades.push({
            id,
            tradeDate,
            transactionDate: tx.transactionDate || tradeDate,
            description:     tx.description     || '',
            type:            tx.type            || 'TRADE',
            netAmount:       tx.netAmount       || 0,
            totalFees:       tx.totalFees       || 0,
            legs,
            strategyIds: [],
            tags: [],
            // Lightweight metadata snapshot attached at ingest time
            meta: {
                ...tsEnrich,
                ...eventEnrich,
            },
        });

        existingIds.add(id);
        added++;
    }

    // Keep sorted newest-first
    store.trades.sort((a, b) => new Date(b.tradeDate) - new Date(a.tradeDate));
    store.lastSyncAt    = new Date().toISOString();
    store.accountHash   = accountHash || store.accountHash;

    // Track the oldest date we have fetched so future syncs can request only newer data
    if (store.trades.length > 0) {
        const dates = store.trades.map(t => t.tradeDate).filter(Boolean).sort();
        store.oldestFetched = dates[0];
    }

    writeJson(TRADES_FILE, store);
    return { added, total: store.trades.length };
}

/**
 * Return trades filtered by optional criteria.
 * @param {object} opts
 * @param {string} [opts.startDate]
 * @param {string} [opts.endDate]
 * @param {string} [opts.symbol]    - partial match on any leg symbol
 * @param {string} [opts.strategyId]
 * @param {string} [opts.assetType] - EQUITY | OPTION | FUTURE
 */
export function getTrades(opts = {}) {
    const store = readTrades();
    let trades = store.trades;

    if (opts.startDate) {
        const from = new Date(opts.startDate).getTime();
        trades = trades.filter(t => new Date(t.tradeDate).getTime() >= from);
    }
    if (opts.endDate) {
        const to = new Date(opts.endDate).getTime();
        trades = trades.filter(t => new Date(t.tradeDate).getTime() <= to);
    }
    if (opts.symbol) {
        const q = opts.symbol.toLowerCase();
        trades = trades.filter(t => t.legs.some(l => l.symbol.toLowerCase().includes(q)));
    }
    if (opts.strategyId) {
        trades = trades.filter(t => t.strategyIds.includes(opts.strategyId));
    }
    if (opts.assetType) {
        trades = trades.filter(t => t.legs.some(l => l.assetType === opts.assetType));
    }

    return trades;
}

/** Tag a trade with a strategyId (idempotent). */
export function addTradeToStrategy(tradeId, strategyId) {
    const store = readTrades();
    const trade = store.trades.find(t => t.id === tradeId);
    if (!trade) return false;
    if (!trade.strategyIds.includes(strategyId)) {
        trade.strategyIds.push(strategyId);
        writeJson(TRADES_FILE, store);
    }
    return true;
}

/** Remove a strategyId tag from a trade. */
export function removeTradeFromStrategy(tradeId, strategyId) {
    const store = readTrades();
    const trade = store.trades.find(t => t.id === tradeId);
    if (!trade) return false;
    trade.strategyIds = trade.strategyIds.filter(id => id !== strategyId);
    writeJson(TRADES_FILE, store);
    return true;
}

// ── STRATEGIES ─────────────────────────────────────────────────────────────

const STRATEGIES_DEFAULT = { strategies: [] };

export function readStrategies() {
    return readJson(STRATEGIES_FILE, STRATEGIES_DEFAULT);
}

/** Return strategies array, optionally filtered. */
export function getStrategies(opts = {}) {
    const { strategies } = readStrategies();
    let result = strategies;
    if (opts.status) result = result.filter(s => s.status === opts.status);
    return result;
}

/**
 * Create or fully replace a strategy.
 * Providing an existing `id` overwrites that strategy.
 */
export function upsertStrategy(strategyData) {
    const store = readStrategies();
    const now = new Date().toISOString();

    const id = strategyData.id || generateId();
    const existing = store.strategies.find(s => s.id === id);

    const strategy = {
        id,
        name:            strategyData.name            || 'Unnamed Strategy',
        type:            strategyData.type            || 'Unknown',
        status:          strategyData.status          || 'open',
        underlying:      strategyData.underlying      || '',
        positionSymbols: strategyData.positionSymbols || [],
        openTradeIds:    strategyData.openTradeIds    || [],
        closeTradeIds:   strategyData.closeTradeIds   || [],
        rolledToId:      strategyData.rolledToId      || null,
        rolledFromId:    strategyData.rolledFromId    || null,
        notes:           strategyData.notes           || '',
        confirmedByUser: strategyData.confirmedByUser ?? true,
        createdAt:       existing?.createdAt          || now,
        updatedAt:       now,
    };

    if (existing) {
        Object.assign(existing, strategy);
    } else {
        store.strategies.push(strategy);
    }

    writeJson(STRATEGIES_FILE, store);
    return strategy;
}

/** Delete a strategy and un-tag its trades. */
export function deleteStrategy(id) {
    const store = readStrategies();
    const idx = store.strategies.findIndex(s => s.id === id);
    if (idx === -1) return false;
    store.strategies.splice(idx, 1);
    writeJson(STRATEGIES_FILE, store);

    // Un-tag trades
    const tradeStore = readTrades();
    let changed = false;
    for (const trade of tradeStore.trades) {
        const before = trade.strategyIds.length;
        trade.strategyIds = trade.strategyIds.filter(sid => sid !== id);
        if (trade.strategyIds.length !== before) changed = true;
    }
    if (changed) writeJson(TRADES_FILE, tradeStore);

    return true;
}

// ── AUTO-DETECTION ─────────────────────────────────────────────────────────

const WINDOW_MS  = 3 * 60 * 1000;  // 3-minute window for same-order grouping
const ROLLOVER_MS = 10 * 60 * 1000; // 10-minute window for rollover detection

/**
 * Analyse local trades and return suggested strategies that have NOT yet
 * been confirmed by the user.  Does not write anything — caller decides
 * whether to save the suggestions.
 *
 * Returns array of suggested strategy objects (same shape as upsertStrategy input).
 */
export function autoDetectStrategies() {
    const trades = getTrades();
    const existingStrategyTradeIds = new Set(
        getStrategies().flatMap(s => [...s.openTradeIds, ...s.closeTradeIds])
    );

    // Only consider OPTION trades not already assigned
    const unassigned = trades.filter(t =>
        t.legs.some(l => l.assetType === 'OPTION') &&
        t.strategyIds.length === 0 &&
        !existingStrategyTradeIds.has(t.id)
    );

    if (!unassigned.length) return [];

    // Sort oldest-first for chronological grouping
    const sorted = [...unassigned].sort((a, b) => new Date(a.tradeDate) - new Date(b.tradeDate));

    const groups = [];
    const used = new Set();

    for (let i = 0; i < sorted.length; i++) {
        if (used.has(sorted[i].id)) continue;
        const anchor = sorted[i];
        const anchorMs = new Date(anchor.tradeDate).getTime();
        const group = [anchor];
        used.add(anchor.id);

        for (let j = i + 1; j < sorted.length; j++) {
            if (used.has(sorted[j].id)) continue;
            const candidate = sorted[j];
            const candMs = new Date(candidate.tradeDate).getTime();
            if (candMs - anchorMs > WINDOW_MS) break;

            // Same underlying as any leg in the group
            const groupUnderlyings = new Set(group.flatMap(t => t.legs.map(l => l.underlyingSymbol)));
            const candidateUnderlyings = new Set(candidate.legs.map(l => l.underlyingSymbol));
            const overlap = [...groupUnderlyings].some(u => candidateUnderlyings.has(u));
            if (overlap) { group.push(candidate); used.add(candidate.id); }
        }

        groups.push(group);
    }

    // For each group determine strategy type and build suggestion
    const suggestions = [];
    for (const group of groups) {
        const allLegs  = group.flatMap(t => t.legs.filter(l => l.assetType === 'OPTION'));
        const underlying = allLegs[0]?.underlyingSymbol || 'Unknown';
        const isOpen   = allLegs.every(l => ['BUY_TO_OPEN','SELL_TO_OPEN','BUY','SELL'].includes(l.instruction));
        const isClose  = allLegs.every(l => ['BUY_TO_CLOSE','SELL_TO_CLOSE'].includes(l.instruction));

        const type    = detectTypeFromLegs(allLegs);
        const date    = new Date(group[0].tradeDate);
        const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });

        suggestions.push({
            id:             generateId(),
            name:           `${type} — ${underlying} ${dateStr}`,
            type,
            status:         isClose ? 'closed' : isOpen ? 'open' : 'partial',
            underlying:     underlying.replace('$', '').replace('.X', ''),
            positionSymbols:isOpen ? allLegs.map(l => l.symbol) : [],
            openTradeIds:   isOpen  ? group.map(t => t.id) : [],
            closeTradeIds:  isClose ? group.map(t => t.id) : [],
            confirmedByUser:false,
        });
    }

    // Rollover detection: a close immediately followed by an open of same underlying
    const rollovers = detectRollovers(sorted, used);
    suggestions.push(...rollovers);

    return suggestions;
}

/** Detect rollover patterns: BUY_TO_CLOSE on symbol A then SELL_TO_OPEN on similar symbol B
 *  within ROLLOVER_MS, same underlying.  Links them as a "Rollover" strategy. */
function detectRollovers(sortedTrades, usedSet) {
    const suggestions = [];
    for (let i = 0; i < sortedTrades.length; i++) {
        const t1 = sortedTrades[i];
        const hasClose = t1.legs.some(l => l.instruction === 'BUY_TO_CLOSE' || l.instruction === 'SELL_TO_CLOSE');
        if (!hasClose) continue;
        const t1Ms = new Date(t1.tradeDate).getTime();
        const underlying1 = t1.legs.find(l => l.underlyingSymbol)?.underlyingSymbol || '';

        for (let j = i + 1; j < sortedTrades.length; j++) {
            const t2 = sortedTrades[j];
            const t2Ms = new Date(t2.tradeDate).getTime();
            if (t2Ms - t1Ms > ROLLOVER_MS) break;

            const hasOpen = t2.legs.some(l => l.instruction === 'SELL_TO_OPEN' || l.instruction === 'BUY_TO_OPEN');
            const underlying2 = t2.legs.find(l => l.underlyingSymbol)?.underlyingSymbol || '';
            if (!hasOpen || underlying1 !== underlying2) continue;

            const dateStr = new Date(t1.tradeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
            suggestions.push({
                id:             generateId(),
                name:           `Rollover — ${underlying1.replace('$','').replace('.X','')} ${dateStr}`,
                type:           'Rollover',
                status:         'rolled',
                underlying:     underlying1.replace('$','').replace('.X',''),
                positionSymbols:t2.legs.map(l => l.symbol),
                openTradeIds:   [t2.id],
                closeTradeIds:  [t1.id],
                confirmedByUser:false,
            });
            break;
        }
    }
    return suggestions;
}

// ── helpers ────────────────────────────────────────────────────────────────

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function detectTypeFromLegs(legs) {
    const calls = legs.filter(l => {
        const sym = l.symbol || '';
        return sym.includes('C') && !sym.includes('P');
    });
    const puts  = legs.filter(l => {
        const sym = l.symbol || '';
        return sym.includes('P') && !sym.includes('C');
    });
    const shorts = legs.filter(l => l.instruction === 'SELL_TO_OPEN');
    const longs  = legs.filter(l => l.instruction === 'BUY_TO_OPEN');

    const n = legs.length;

    if (n === 4 && calls.length === 2 && puts.length === 2) return 'Iron Condor';
    if (n === 3) return 'Butterfly';
    if (n === 2) {
        if (calls.length === 2) return shorts.length === 1 ? 'Call Spread' : 'Long Strangle';
        if (puts.length  === 2) return shorts.length === 1 ? 'Put Spread'  : 'Long Strangle';
        if (calls.length === 1 && puts.length === 1) {
            if (shorts.length === 2) return 'Short Strangle';
            if (longs.length  === 2) return 'Long Strangle';
        }
    }
    if (n === 1) {
        const l = legs[0];
        const isCall = (l.symbol || '').includes('C');
        const isShort = l.instruction === 'SELL_TO_OPEN';
        if (isCall)  return isShort ? 'Short Call' : 'Long Call';
        return isShort ? 'Short Put' : 'Long Put';
    }
    return 'Custom';
}
