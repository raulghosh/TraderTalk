import { NextResponse } from 'next/server';
import { buildFullContext } from '@/lib/contextBuilder';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/chat/context
 * Assembles the full AI context server-side, including live positions
 * with Greeks fetched from Schwab quotes.
 */
export async function GET() {
    try {
        let positions = [];
        let accountInfo = null;

        // Fetch live accounts + positions
        try {
            const data = await schwabFetch('/accounts?fields=positions');
            const accts = Array.isArray(data) ? data : [data];
            const acct  = accts[0]?.securitiesAccount || accts[0] || {};
            const bal   = acct.currentBalances || {};
            accountInfo = {
                equity:           bal.liquidationValue || bal.equity     || 0,
                cashBalance:      bal.cashBalance      || 0,
                longMarketValue:  bal.longMarketValue  || 0,
                shortMarketValue: bal.shortMarketValue || 0,
            };
            positions = acct.positions || [];
        } catch (e) {
            console.warn('[chat/context] Could not fetch accounts:', e.message);
        }

        // Fetch Greeks for option positions via quotes
        let greeksBySymbol = {};
        try {
            const optionSymbols = positions
                .filter(p => p.instrument?.assetType === 'OPTION')
                .map(p => p.instrument.symbol)
                .filter(Boolean);

            if (optionSymbols.length > 0) {
                const quotes = await schwabFetch(
                    `/marketdata/quotes?symbols=${encodeURIComponent(optionSymbols.join(','))}`
                );
                for (const [sym, val] of Object.entries(quotes || {})) {
                    const q = val?.quote || {};
                    greeksBySymbol[sym] = {
                        delta: q.delta  ?? null,
                        gamma: q.gamma  ?? null,
                        theta: q.theta  ?? null,
                        vega:  q.vega   ?? null,
                        iv:    q.volatility ?? null,
                        bid:   q.bidPrice   ?? null,
                        ask:   q.askPrice   ?? null,
                        last:  q.lastPrice  ?? null,
                    };
                }
            }
        } catch (e) {
            console.warn('[chat/context] Could not fetch Greeks:', e.message);
        }

        // Enrich positions with Greeks
        const enrichedPositions = positions.map(p => {
            const inst    = p.instrument || {};
            const sym     = inst.symbol  || '';
            const isOpt   = inst.assetType === 'OPTION';
            const greeks  = isOpt ? (greeksBySymbol[sym] || {}) : {};
            const qty     = p.longQuantity || -(p.shortQuantity || 0);
            const isShort = (p.shortQuantity || 0) > 0;

            return {
                symbol:      sym,
                description: inst.description || '',
                type:        inst.assetType   || 'EQUITY',
                underlying:  inst.underlyingSymbol || sym,
                qty,
                isShort,
                avgPrice:    p.averagePrice || 0,
                marketValue: p.marketValue  || 0,
                dayPnl:      p.currentDayProfitLoss || 0,
                // Greeks (options only)
                ...(isOpt ? {
                    delta:  greeks.delta,
                    gamma:  greeks.gamma,
                    theta:  greeks.theta,
                    vega:   greeks.vega,
                    iv:     greeks.iv,
                    // Dollar theta per day (theta × qty × 100)
                    thetaDollarsPerDay: greeks.theta != null
                        ? greeks.theta * Math.abs(qty) * (isShort ? -1 : 1) * 100
                        : null,
                } : {}),
            };
        });

        // Compute portfolio-level Greeks summary
        const optPositions = enrichedPositions.filter(p => p.type === 'OPTION');
        const portfolioGreeks = optPositions.length > 0 ? {
            totalThetaPerDay: optPositions.reduce((s, p) => {
                if (p.thetaDollarsPerDay == null) return s;
                return s + p.thetaDollarsPerDay;
            }, 0),
            totalDelta: optPositions.reduce((s, p) => {
                if (p.delta == null) return s;
                const sign = p.isShort ? -1 : 1;
                return s + p.delta * Math.abs(p.qty) * sign;
            }, 0),
            totalGamma: optPositions.reduce((s, p) => {
                if (p.gamma == null) return s;
                const sign = p.isShort ? -1 : 1;
                return s + p.gamma * Math.abs(p.qty) * sign;
            }, 0),
            totalVega: optPositions.reduce((s, p) => {
                if (p.vega == null) return s;
                const sign = p.isShort ? -1 : 1;
                return s + p.vega * Math.abs(p.qty) * sign;
            }, 0),
            positionCount: optPositions.length,
        } : null;

        const ctx = await buildFullContext(enrichedPositions, accountInfo);

        return NextResponse.json({ ...ctx, portfolioGreeks });
    } catch (err) {
        console.error('[chat/context]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
