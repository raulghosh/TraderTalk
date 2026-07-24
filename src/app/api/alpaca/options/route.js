/**
 * GET /api/alpaca/options
 *
 * Fetches options chain snapshot from Alpaca for an underlying symbol.
 * Returns Greeks, IV, bid/ask, OI, volume for each contract.
 *
 * Alpaca options data is the "indicative" feed (free tier).
 * For equities + ETFs this is solid. Index options (SPX, NDX) are NOT
 * supported by Alpaca — use Schwab for those.
 *
 * Query params:
 *   symbol   — Required. Underlying ticker e.g. "SPY", "AAPL", "QQQ"
 *              NOTE: No $ prefix for Alpaca (use SPY not $SPX)
 *   dte_min  — Min days to expiration (default 0)
 *   dte_max  — Max days to expiration (default 60)
 *   type     — "call" | "put" | "" (both, default)
 *
 * Response: {
 *   symbol, expiries, chain: { [occ_symbol]: { strike, expiry, type, bid, ask, iv, delta, gamma, theta, vega, oi, volume } }
 * }
 */

import { NextResponse } from 'next/server';
import { fetchOptionsSnapshot } from '@/lib/alpacaServer';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbol  = searchParams.get('symbol');
    const dteMin  = parseInt(searchParams.get('dte_min') || '0',  10);
    const dteMax  = parseInt(searchParams.get('dte_max') || '60', 10);
    const type    = searchParams.get('type') || '';  // '' = both

    if (!symbol) {
        return NextResponse.json({ error: 'symbol is required' }, { status: 400 });
    }

    // Alpaca doesn't support index symbols ($SPX, $NDX, $RUT)
    if (symbol.startsWith('$')) {
        return NextResponse.json(
            { error: 'Alpaca options does not support index symbols (no $ prefix). Use Schwab for index options.' },
            { status: 400 }
        );
    }

    const today = new Date();
    const expirationDateGte = new Date(today.getTime() + dteMin * 86400000)
        .toISOString().split('T')[0];
    const expirationDateLte = new Date(today.getTime() + dteMax * 86400000)
        .toISOString().split('T')[0];

    try {
        const snapshots = await fetchOptionsSnapshot(symbol.toUpperCase(), {
            expirationDateGte,
            expirationDateLte,
            type: type || undefined,
        });

        // Normalize snapshot map into clean chain
        const chain = {};
        const expiriesSet = new Set();

        for (const [occSym, snap] of Object.entries(snapshots)) {
            const details  = snap.details || {};
            const greeks   = snap.greeks  || {};
            const quote    = snap.latestQuote || {};
            const trade    = snap.latestTrade || {};

            const expiry = details.expiration_date || '';
            expiriesSet.add(expiry);

            chain[occSym] = {
                symbol:        occSym,
                underlying:    details.underlying_symbol || symbol.toUpperCase(),
                type:          details.type || '',          // 'call' | 'put'
                strike:        details.strike_price || null,
                expiry,
                dte:           expiry ? Math.round((new Date(expiry) - today) / 86400000) : null,
                bid:           quote.bp  != null ? Math.round(quote.bp  * 100) / 100 : null,
                ask:           quote.ap  != null ? Math.round(quote.ap  * 100) / 100 : null,
                mid:           (quote.bp != null && quote.ap != null)
                                   ? Math.round((quote.bp + quote.ap) * 50) / 100
                                   : null,
                last:          trade.p  != null ? Math.round(trade.p   * 100) / 100 : null,
                iv:            snap.impliedVolatility != null
                                   ? Math.round(snap.impliedVolatility * 10000) / 100  // as %
                                   : null,
                delta:         greeks.delta  != null ? Math.round(greeks.delta  * 10000) / 10000 : null,
                gamma:         greeks.gamma  != null ? Math.round(greeks.gamma  * 10000) / 10000 : null,
                theta:         greeks.theta  != null ? Math.round(greeks.theta  * 10000) / 10000 : null,
                vega:          greeks.vega   != null ? Math.round(greeks.vega   * 10000) / 10000 : null,
                rho:           greeks.rho    != null ? Math.round(greeks.rho    * 10000) / 10000 : null,
                oi:            snap.openInterest || null,
                volume:        snap.volume       || null,
            };
        }

        const expiries = Array.from(expiriesSet).sort();

        return NextResponse.json({
            symbol:      symbol.toUpperCase(),
            expiries,
            contractCount: Object.keys(chain).length,
            chain,
        });
    } catch (err) {
        console.error('[Alpaca Options] Error:', err.message);
        return NextResponse.json({ error: err.message }, { status: 502 });
    }
}
