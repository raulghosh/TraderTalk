/**
 * GET /api/alpaca/quotes
 *
 * Fetches real-time snapshots (latest quote + trade + daily bar) from Alpaca.
 * Works without Schwab authentication — great fallback for any market data need.
 *
 * Query params:
 *   symbols  — Comma-separated tickers. e.g. "SPY,QQQ,AAPL" (required)
 *
 * Response: {
 *   [symbol]: {
 *     price, change, changePct, open, high, low, close, volume,
 *     bid, ask, bidSize, askSize, timestamp
 *   }
 * }
 */

import { NextResponse } from 'next/server';
import { fetchSnapshots } from '@/lib/alpacaServer';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbolsParam = searchParams.get('symbols');

    if (!symbolsParam) {
        return NextResponse.json({ error: 'symbols is required (comma-separated)' }, { status: 400 });
    }

    const symbols = symbolsParam.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    if (symbols.length === 0) {
        return NextResponse.json({ error: 'No valid symbols provided' }, { status: 400 });
    }
    if (symbols.length > 50) {
        return NextResponse.json({ error: 'Max 50 symbols per request' }, { status: 400 });
    }

    try {
        const snapshots = await fetchSnapshots(symbols);

        // Normalize to a clean flat structure
        const result = {};
        for (const sym of symbols) {
            const snap = snapshots[sym];
            if (!snap) {
                result[sym] = null;
                continue;
            }

            const trade    = snap.latestTrade   || {};
            const quote    = snap.latestQuote   || {};
            const daily    = snap.dailyBar      || {};
            const prevDay  = snap.prevDailyBar  || {};

            const price    = trade.p || daily.c || null;
            const prevClose = prevDay.c || null;
            const change    = price != null && prevClose != null ? price - prevClose : null;
            const changePct = change != null && prevClose ? (change / prevClose) * 100 : null;

            result[sym] = {
                price:     price     != null ? Math.round(price     * 100) / 100 : null,
                change:    change    != null ? Math.round(change    * 100) / 100 : null,
                changePct: changePct != null ? Math.round(changePct * 100) / 100 : null,
                open:      daily.o   != null ? Math.round(daily.o   * 100) / 100 : null,
                high:      daily.h   != null ? Math.round(daily.h   * 100) / 100 : null,
                low:       daily.l   != null ? Math.round(daily.l   * 100) / 100 : null,
                close:     daily.c   != null ? Math.round(daily.c   * 100) / 100 : null,
                volume:    daily.v   || null,
                bid:       quote.bp  != null ? Math.round(quote.bp  * 100) / 100 : null,
                ask:       quote.ap  != null ? Math.round(quote.ap  * 100) / 100 : null,
                bidSize:   quote.bs  || null,
                askSize:   quote.as  || null,
                timestamp: trade.t   || quote.t  || null,
            };
        }

        return NextResponse.json(result);
    } catch (err) {
        console.error('[Alpaca Quotes] Error:', err.message);
        return NextResponse.json({ error: err.message }, { status: 502 });
    }
}
