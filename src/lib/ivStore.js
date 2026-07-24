/**
 * ivStore.js — IV snapshot store for computing IV Rank and IV Percentile.
 *
 * Stores daily ATM IV snapshots per symbol in data/iv-snapshots.json.
 * After 20+ snapshots, computes IV Rank and IV Percentile.
 *
 * IV Rank = (current - 52wk_low) / (52wk_high - 52wk_low) × 100
 * IV Percentile = (% of days in past year with IV below current) × 100
 */

import fs   from 'fs';
import path from 'path';

const DATA_DIR  = path.join(process.cwd(), 'data');
const IV_FILE   = path.join(DATA_DIR, 'iv-snapshots.json');
const MAX_SNAPSHOTS = 260; // ~1 year of trading days

function ensureDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readStore() {
    try {
        if (!fs.existsSync(IV_FILE)) return {};
        return JSON.parse(fs.readFileSync(IV_FILE, 'utf8'));
    } catch { return {}; }
}

function writeStore(data) {
    ensureDir();
    fs.writeFileSync(IV_FILE, JSON.stringify(data, null, 2), 'utf8');
}

/**
 * Take a daily IV snapshot for a symbol.
 * Deduplicates by date (only one snapshot per calendar day).
 */
export function takeSnapshot(symbol, atmIv) {
    const store = readStore();
    const key = symbol.toUpperCase();
    const today = new Date().toISOString().split('T')[0];

    if (!store[key]) {
        store[key] = { snapshots: [] };
    }

    // Don't duplicate today
    const existing = store[key].snapshots.find(s => s.date === today);
    if (existing) {
        existing.atmIv = atmIv;
    } else {
        store[key].snapshots.push({ date: today, atmIv });
    }

    // Cap at MAX_SNAPSHOTS
    if (store[key].snapshots.length > MAX_SNAPSHOTS) {
        store[key].snapshots = store[key].snapshots.slice(-MAX_SNAPSHOTS);
    }

    writeStore(store);
    return store[key];
}

/**
 * Get IV rank and percentile for a symbol.
 * Returns null values if fewer than 20 snapshots.
 */
export function getIvMetrics(symbol) {
    const store = readStore();
    const key = symbol.toUpperCase();
    const entry = store[key];

    if (!entry || !entry.snapshots || entry.snapshots.length < 2) {
        return { symbol: key, currentIv: null, ivRank: null, ivPercentile: null, snapshotCount: 0, minSnapshotsNeeded: 20 };
    }

    const snapshots = entry.snapshots;
    const current = snapshots[snapshots.length - 1].atmIv;
    const count = snapshots.length;

    if (count < 20) {
        return { symbol: key, currentIv: current, ivRank: null, ivPercentile: null, snapshotCount: count, minSnapshotsNeeded: 20 };
    }

    const ivValues = snapshots.map(s => s.atmIv);
    const low  = Math.min(...ivValues);
    const high = Math.max(...ivValues);

    // IV Rank
    const ivRank = high === low ? 50 : Math.round(((current - low) / (high - low)) * 10000) / 100;

    // IV Percentile (% of days below current)
    const belowCount = ivValues.filter(v => v < current).length;
    const ivPercentile = Math.round((belowCount / count) * 10000) / 100;

    return {
        symbol: key,
        currentIv: Math.round(current * 100) / 100,
        ivRank,
        ivPercentile,
        iv52wkHigh: Math.round(high * 100) / 100,
        iv52wkLow:  Math.round(low  * 100) / 100,
        snapshotCount: count,
    };
}

/**
 * Get IV metrics for multiple symbols at once.
 */
export function getIvMetricsBatch(symbols) {
    return symbols.map(s => getIvMetrics(s));
}

/**
 * Get all stored symbols.
 */
export function getTrackedSymbols() {
    const store = readStore();
    return Object.keys(store);
}
