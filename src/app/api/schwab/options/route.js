/**
 * GET /api/schwab/options
 *
 * Proxy for Schwab's options chain endpoint.
 * Falls back to Alpaca for equity/ETF options when Schwab is not connected.
 *
 * Query params:
 *   symbol         — Required. e.g. "SPY", "$SPX", "AAPL"
 *   contractType   — "CALL" | "PUT" | "ALL" (default ALL)
 *   strikeCount    — Number of strikes around ATM (default 20)
 *   fromDate       — Start expiration date YYYY-MM-DD
 *   toDate         — End expiration date YYYY-MM-DD
 *   dteMin         — Min days to expiry (alternative to fromDate)
 *   dteMax         — Max days to expiry (alternative to toDate, default 60)
 */

import { NextResponse } from 'next/server';
import { schwabFetch, getTokens } from '@/lib/schwabServer';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbol       = searchParams.get('symbol');
    const contractType = searchParams.get('contractType') || 'ALL';
    const strikeCount  = searchParams.get('strikeCount')  || '20';
    const dteMin       = parseInt(searchParams.get('dteMin') || '0',  10);
    const dteMax       = parseInt(searchParams.get('dteMax') || '60', 10);

    if (!symbol) {
        return NextResponse.json({ error: 'symbol is required' }, { status: 400 });
    }

    // Build date range from DTE params
    const today = new Date();
    const fromDate = searchParams.get('fromDate')
        || new Date(today.getTime() + dteMin * 86400000).toISOString().split('T')[0];
    const toDate = searchParams.get('toDate')
        || new Date(today.getTime() + dteMax * 86400000).toISOString().split('T')[0];

    // Normalize symbol: add $ prefix for index symbols sent without it
    const normalizedSymbol = /^(SPX|NDX|RUT|DJI|VIX)$/i.test(symbol)
        ? `$${symbol.toUpperCase()}`
        : symbol.toUpperCase();

    try {
        // Try Schwab first
        const tokens = await getTokens();
        if (tokens) {
            const params = new URLSearchParams({
                symbol: normalizedSymbol,
                contractType,
                strikeCount,
                fromDate,
                toDate,
                includeUnderlyingQuote: 'true',
            });

            const data = await schwabFetch(`/marketdata/chains?${params.toString()}`);

            return NextResponse.json({
                source: 'schwab',
                symbol: normalizedSymbol,
                underlying: data.underlying || null,
                status: data.status,
                callExpDateMap: data.callExpDateMap || {},
                putExpDateMap: data.putExpDateMap || {},
                underlyingPrice: data.underlyingPrice || data.underlying?.last || null,
            });
        }

        // Fallback: Alpaca (equity/ETF only, no index options)
        if (normalizedSymbol.startsWith('$')) {
            return NextResponse.json(
                { error: `Index options (${normalizedSymbol}) require Schwab connection. Connect via Settings → Integrations.` },
                { status: 401 }
            );
        }

        // Redirect to Alpaca options endpoint
        const alpacaRes = await fetch(
            `${request.headers.get('origin') || 'http://localhost:3000'}/api/alpaca/options?symbol=${encodeURIComponent(symbol)}&dte_min=${dteMin}&dte_max=${dteMax}`,
        );
        const alpacaData = await alpacaRes.json();

        if (!alpacaRes.ok) {
            return NextResponse.json({ error: alpacaData.error || 'Alpaca options fetch failed' }, { status: 502 });
        }

        return NextResponse.json({
            source: 'alpaca',
            ...alpacaData,
        });
    } catch (err) {
        const status = err.message.includes('Not authenticated') ? 401 : 500;
        return NextResponse.json({ error: err.message }, { status });
    }
}
