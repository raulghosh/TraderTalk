/**
 * /api/iv-snapshot
 *
 * GET  ?symbols=SPY,AAPL  → Get IV metrics (rank, percentile) for symbols
 * POST { symbols: [...] } → Take a snapshot of current ATM IV for symbols
 *
 * The POST endpoint should be called daily (or on-demand) to build up history.
 */

import { NextResponse } from 'next/server';
import { takeSnapshot, getIvMetricsBatch, getTrackedSymbols } from '@/lib/ivStore';
import { schwabFetch, getTokens } from '@/lib/schwabServer';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbolsParam = searchParams.get('symbols');

    const symbols = symbolsParam
        ? symbolsParam.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
        : getTrackedSymbols();

    if (symbols.length === 0) {
        return NextResponse.json({ metrics: [], message: 'No symbols tracked yet. POST to take your first snapshot.' });
    }

    const metrics = getIvMetricsBatch(symbols);
    return NextResponse.json({ metrics });
}

export async function POST(request) {
    try {
        const body = await request.json();
        const symbols = (body.symbols || []).map(s => s.trim().toUpperCase()).filter(Boolean);

        if (symbols.length === 0) {
            return NextResponse.json({ error: 'symbols array is required' }, { status: 400 });
        }

        // Try to get ATM IV from Schwab chains
        const tokens = await getTokens();
        const results = [];

        for (const symbol of symbols) {
            try {
                let atmIv = null;

                if (tokens) {
                    // Fetch a tight chain (2 strikes) to get ATM IV
                    const chainData = await schwabFetch(
                        `/marketdata/chains?symbol=${encodeURIComponent(symbol)}&contractType=ALL&strikeCount=2&includeUnderlyingQuote=true`
                    );

                    // Find ATM straddle IV: average of nearest call and put IVs
                    const callMap = chainData.callExpDateMap || {};
                    const putMap  = chainData.putExpDateMap  || {};

                    // Get first expiry
                    const firstCallExpiry = Object.keys(callMap)[0];
                    const firstPutExpiry  = Object.keys(putMap)[0];

                    if (firstCallExpiry && firstPutExpiry) {
                        const callStrikes = callMap[firstCallExpiry];
                        const putStrikes  = putMap[firstPutExpiry];
                        const allCallIVs  = Object.values(callStrikes).flat().map(c => c.volatility).filter(v => v > 0);
                        const allPutIVs   = Object.values(putStrikes).flat().map(c => c.volatility).filter(v => v > 0);

                        if (allCallIVs.length && allPutIVs.length) {
                            // Midpoint of ATM call and put IV
                            atmIv = (allCallIVs[0] + allPutIVs[0]) / 2;
                        }
                    }
                }

                if (atmIv != null && atmIv > 0) {
                    takeSnapshot(symbol, atmIv);
                    results.push({ symbol, atmIv: Math.round(atmIv * 10000) / 100, status: 'ok' });
                } else {
                    results.push({ symbol, status: 'skipped', reason: 'Could not determine ATM IV' });
                }
            } catch (err) {
                results.push({ symbol, status: 'error', reason: err.message });
            }
        }

        return NextResponse.json({ results });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
