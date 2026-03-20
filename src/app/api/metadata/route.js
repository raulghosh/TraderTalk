/**
 * /api/metadata
 *
 * GET  ?date=YYYY-MM-DD           → metadata for a single date
 * GET  ?dates=2026-01-01,2026-03-19 → metadata for a comma-separated list of dates
 * POST { dates: [...], forceRefresh: false, fetchMacro: true }
 *       → batch-enrich + cache; returns { results, cached, fetched }
 */

import { NextResponse } from 'next/server';
import { enrichAll, enrichDates, getMetadataFromCache } from '@/lib/metadataEnricher';
import { computeFearGreed } from '@/lib/fearGreed';

// ── GET ────────────────────────────────────────────────────────────────────

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const date  = searchParams.get('date');
    const dates = searchParams.get('dates');

    if (date) {
        // Single date — check cache first, skip FRED for speed
        const cached = getMetadataFromCache(date);
        // If macro data is missing, trigger a FRED fetch
        if (!cached.fedFundsRate) {
            try {
                const full = await enrichAll(date, { fetchMacro: true });
                const fg = computeFearGreed(full);
                return NextResponse.json({ metadata: { ...full, fearGreed: fg } });
            } catch {
                const fg = computeFearGreed(cached);
                return NextResponse.json({ metadata: { ...cached, fearGreed: fg } });
            }
        }
        const fg = computeFearGreed(cached);
        return NextResponse.json({ metadata: { ...cached, fearGreed: fg } });
    }

    if (dates) {
        const dateList = dates.split(',').map(d => d.trim()).filter(Boolean);
        const results  = {};
        for (const d of dateList) results[d] = getMetadataFromCache(d);
        return NextResponse.json({ results });
    }

    return NextResponse.json({ error: 'Provide ?date= or ?dates=' }, { status: 400 });
}

// ── POST ───────────────────────────────────────────────────────────────────

export async function POST(request) {
    let body = {};
    try { body = await request.json(); } catch { /* empty body ok */ }

    const {
        dates        = [],
        forceRefresh = false,
        fetchMacro   = true,
    } = body;

    if (!Array.isArray(dates) || dates.length === 0) {
        return NextResponse.json({ error: '`dates` array required' }, { status: 400 });
    }

    if (dates.length > 365) {
        return NextResponse.json({ error: 'Max 365 dates per request' }, { status: 400 });
    }

    try {
        const results = await enrichDates(dates, { fetchMacro, forceRefresh });

        const cached  = Object.keys(results).filter(d => !forceRefresh).length;
        const fetched = Object.keys(results).length;

        return NextResponse.json({ results, cached, fetched }, { status: 200 });
    } catch (err) {
        console.error('[metadata] enrichDates error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
