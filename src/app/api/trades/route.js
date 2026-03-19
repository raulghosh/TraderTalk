/**
 * GET /api/trades
 *
 * Returns locally stored trades.  All params are optional.
 *
 * Query params:
 *   startDate  — ISO date string
 *   endDate    — ISO date string
 *   symbol     — partial symbol match
 *   strategyId — filter to trades tagged with this strategy
 *   assetType  — EQUITY | OPTION | FUTURE
 *   limit      — max number of results (default 500)
 */
import { NextResponse } from 'next/server';
import { getTrades, readTrades } from '@/lib/tradeStore';

export async function GET(req) {
    try {
        const { searchParams } = new URL(req.url, 'http://localhost');
        const opts = {};
        if (searchParams.get('startDate'))  opts.startDate  = searchParams.get('startDate');
        if (searchParams.get('endDate'))    opts.endDate    = searchParams.get('endDate');
        if (searchParams.get('symbol'))     opts.symbol     = searchParams.get('symbol');
        if (searchParams.get('strategyId')) opts.strategyId = searchParams.get('strategyId');
        if (searchParams.get('assetType'))  opts.assetType  = searchParams.get('assetType');

        const trades = getTrades(opts);
        const limit  = parseInt(searchParams.get('limit') || '500', 10);
        const meta   = readTrades();

        return NextResponse.json({
            trades: trades.slice(0, limit),
            total: trades.length,
            lastSyncAt: meta.lastSyncAt,
        });
    } catch (err) {
        console.error('[GET /api/trades]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
