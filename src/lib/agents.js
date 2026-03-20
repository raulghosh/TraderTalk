/**
 * agents.js — Tool functions for the TraderTalk AI chatbot.
 *
 * Each agent function:
 * - Receives structured params from the AI
 * - Executes the task (fetch data, compute, etc.)
 * - Returns a result object that gets injected back into the conversation
 */

import { schwabFetch } from './schwabServer.js';
import { addToWatchlist, removeFromWatchlist, getWatchlist } from './watchlistStore.js';

// ── Tool definitions (sent to Gemini as function declarations) ─────────

export const TOOL_DEFINITIONS = [
    {
        name: 'calculate_greeks',
        description: 'Calculate aggregated options Greeks for a set of legs or for the entire portfolio. Add up delta, gamma, theta, vega across all legs accounting for quantity and long/short direction.',
        parameters: {
            type: 'object',
            properties: {
                scope: {
                    type: 'string',
                    enum: ['portfolio', 'custom'],
                    description: 'portfolio = compute for all open option positions; custom = compute for specific legs provided',
                },
                legs: {
                    type: 'array',
                    description: 'Only used when scope=custom. Each leg: { symbol, qty, delta, gamma, theta, vega, isShort }',
                    items: {
                        type: 'object',
                        properties: {
                            symbol: { type: 'string' },
                            qty: { type: 'number' },
                            delta: { type: 'number' },
                            gamma: { type: 'number' },
                            theta: { type: 'number' },
                            vega: { type: 'number' },
                            isShort: { type: 'boolean' },
                        },
                    },
                },
            },
            required: ['scope'],
        },
    },
    {
        name: 'show_chart',
        description: 'Open a price chart for a given symbol with technical indicators. Use this when the user asks to see a chart, price history, or technical analysis.',
        parameters: {
            type: 'object',
            properties: {
                symbol: { type: 'string', description: 'Ticker symbol. For indices use $SPX, $NDX. For futures use /ES, /NQ.' },
                periodType: { type: 'string', enum: ['day', 'month', 'year'] },
                period: { type: 'number' },
                frequencyType: { type: 'string', enum: ['minute', 'daily', 'weekly', 'monthly'] },
                frequency: { type: 'number' },
                indicators: { type: 'array', items: { type: 'string' }, description: 'e.g. ["SMA50", "EMA21", "BB20"]' },
            },
            required: ['symbol'],
        },
    },
    {
        name: 'analyze_options_chain',
        description: 'Fetch the options chain for a symbol and analyze it. Can compute: volatility surface (IV by strike and expiry), put/call skew, max pain, put/call ratio, unusual volume.',
        parameters: {
            type: 'object',
            properties: {
                symbol: { type: 'string', description: 'Underlying symbol. For equities/ETFs: AAPL, SPY, QQQ, IWM. For indices use $ prefix: $SPX, $NDX, $RUT, $VIX. IMPORTANT: SPX → $SPX, NDX → $NDX, RUT → $RUT.' },
                analysis: {
                    type: 'string',
                    enum: ['vol_surface', 'skew', 'max_pain', 'put_call_ratio', 'summary'],
                    description: 'Type of analysis to perform',
                },
                strikeCount: { type: 'number', description: 'Number of strikes around ATM to include. Default 20.' },
            },
            required: ['symbol', 'analysis'],
        },
    },
    {
        name: 'manage_watchlist',
        description: 'Add or remove a symbol from the watchlist, or list current watchlist items.',
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['add', 'remove', 'list'] },
                symbol: { type: 'string', description: 'Required for add/remove' },
                note: { type: 'string', description: 'Optional note when adding' },
            },
            required: ['action'],
        },
    },
];

// ── Tool execution ─────────────────────────────────────────────────────

export async function executeTool(name, params, context = {}) {
    switch (name) {
        case 'calculate_greeks':
            return await calcGreeks(params, context);
        case 'show_chart':
            return showChart(params);
        case 'analyze_options_chain':
            return await analyzeChain(params);
        case 'manage_watchlist':
            return manageWatchlist(params);
        default:
            return { error: `Unknown tool: ${name}` };
    }
}

// ── calculate_greeks ───────────────────────────────────────────────────

async function calcGreeks(params, context) {
    let legs;

    if (params.scope === 'portfolio') {
        // Fetch live positions + Greeks from Schwab
        try {
            const data = await schwabFetch('/accounts?fields=positions');
            const accts = Array.isArray(data) ? data : [data];
            const acct = accts[0]?.securitiesAccount || accts[0] || {};
            const positions = (acct.positions || []).filter(p => p.instrument?.assetType === 'OPTION');

            if (positions.length === 0) return { result: 'No open option positions found.' };

            // Fetch Greeks via quotes
            const syms = positions.map(p => p.instrument.symbol).filter(Boolean);
            const quotes = await schwabFetch(`/marketdata/quotes?symbols=${encodeURIComponent(syms.join(','))}`);

            legs = positions.map(p => {
                const sym = p.instrument.symbol;
                const q = quotes?.[sym]?.quote || {};
                const qty = p.longQuantity || p.shortQuantity || 0;
                const isShort = (p.shortQuantity || 0) > 0;
                return {
                    symbol: sym,
                    underlying: p.instrument.underlyingSymbol || sym,
                    description: p.instrument.description || '',
                    qty,
                    isShort,
                    delta: q.delta ?? null,
                    gamma: q.gamma ?? null,
                    theta: q.theta ?? null,
                    vega: q.vega ?? null,
                    iv: q.volatility ?? null,
                    marketValue: p.marketValue || 0,
                    dayPnl: p.currentDayProfitLoss || 0,
                };
            });
        } catch (err) {
            return { error: `Failed to fetch positions: ${err.message}` };
        }
    } else {
        legs = params.legs || [];
    }

    // Aggregate
    let totalDelta = 0, totalGamma = 0, totalTheta = 0, totalVega = 0;
    const perLeg = [];

    for (const leg of legs) {
        const sign = leg.isShort ? -1 : 1;
        const q = Math.abs(leg.qty || 1);
        const dDelta = (leg.delta || 0) * q * sign;
        const dGamma = (leg.gamma || 0) * q * sign;
        const dTheta = (leg.theta || 0) * q * sign * 100; // dollars/day
        const dVega  = (leg.vega  || 0) * q * sign;

        totalDelta += dDelta;
        totalGamma += dGamma;
        totalTheta += dTheta;
        totalVega  += dVega;

        perLeg.push({
            symbol: leg.symbol,
            underlying: leg.underlying || '',
            description: leg.description || '',
            qty: `${leg.isShort ? 'SHORT' : 'LONG'} ${q}`,
            delta: leg.delta,
            gamma: leg.gamma,
            theta: leg.theta,
            vega: leg.vega,
            iv: leg.iv,
            thetaDollars: dTheta,
            contribution: { delta: dDelta, gamma: dGamma, theta: dTheta, vega: dVega },
        });
    }

    return {
        portfolioGreeks: {
            totalDelta: Math.round(totalDelta * 1000) / 1000,
            totalGamma: Math.round(totalGamma * 10000) / 10000,
            totalThetaPerDay: Math.round(totalTheta * 100) / 100,
            totalVega: Math.round(totalVega * 1000) / 1000,
            positionCount: legs.length,
            interpretation: {
                direction: totalDelta > 0.1 ? 'net long (bullish bias)' : totalDelta < -0.1 ? 'net short (bearish bias)' : 'roughly delta neutral',
                decay: totalTheta > 0 ? `collecting $${totalTheta.toFixed(2)}/day in theta` : `paying $${Math.abs(totalTheta).toFixed(2)}/day in theta`,
                volExposure: totalVega > 0 ? 'benefits from rising IV' : 'benefits from falling IV',
            },
        },
        legs: perLeg,
    };
}

// ── show_chart ─────────────────────────────────────────────────────────

function showChart(params) {
    const p = new URLSearchParams({ symbol: params.symbol });
    if (params.periodType) p.set('periodType', params.periodType);
    if (params.period != null) p.set('period', params.period);
    if (params.frequencyType) p.set('frequencyType', params.frequencyType);
    if (params.frequency != null) p.set('frequency', params.frequency);
    if (params.indicators?.length) p.set('indicators', params.indicators.join(','));
    return { type: 'chart', url: `/charts?${p}` };
}

// ── analyze_options_chain ──────────────────────────────────────────────

// Normalize index symbols — Schwab chains API requires $ prefix for indices
const INDEX_MAP = {
    SPX: '$SPX', NDX: '$NDX', RUT: '$RUT', VIX: '$VIX',
    DJI: '$DJI', COMPX: '$COMPX', OEX: '$OEX',
};

async function analyzeChain(params) {
    const { analysis, strikeCount = 20 } = params;
    // Normalize: "SPX" → "$SPX", already-correct "$SPX" stays as-is
    const rawSym = (params.symbol || '').toUpperCase().trim();
    const symbol = INDEX_MAP[rawSym] || params.symbol;

    try {
        const chainData = await schwabFetch(
            `/marketdata/chains?symbol=${encodeURIComponent(symbol)}&contractType=ALL&strikeCount=${strikeCount}`
        );

        if (!chainData || chainData.status === 'FAILED') {
            return { error: `No options chain data for ${symbol}. The market may be closed or the symbol may be invalid.` };
        }

        const underlyingPrice = chainData.underlyingPrice || chainData.underlying?.last || 0;
        const callMap = chainData.callExpDateMap || {};
        const putMap  = chainData.putExpDateMap  || {};

        switch (analysis) {
            case 'vol_surface':
                return buildVolSurface(callMap, putMap, underlyingPrice, symbol);
            case 'skew':
                return buildSkew(callMap, putMap, underlyingPrice, symbol);
            case 'max_pain':
                return buildMaxPain(callMap, putMap, underlyingPrice, symbol);
            case 'put_call_ratio':
                return buildPutCallRatio(callMap, putMap, symbol);
            case 'summary':
                return buildChainSummary(callMap, putMap, underlyingPrice, symbol);
            default:
                return { error: `Unknown analysis: ${analysis}` };
        }
    } catch (err) {
        return { error: `Options chain fetch failed: ${err.message}` };
    }
}

function buildVolSurface(callMap, putMap, spotPrice, symbol) {
    // Schwab chain format: { "2026-04-17:45": { "250.0": [{...contract}] } }
    const surface = [];
    for (const [expiryKey, strikes] of Object.entries(callMap)) {
        const expiry = expiryKey.split(':')[0];
        const daysToExp = Math.max(1, Math.round((new Date(expiry) - new Date()) / 86400000));
        for (const [strike, contracts] of Object.entries(strikes)) {
            const c = contracts[0] || {};
            if (c.volatility != null && c.volatility > 0) {
                surface.push({
                    expiry, daysToExp,
                    strike: parseFloat(strike),
                    moneyness: ((parseFloat(strike) / spotPrice) - 1) * 100,
                    iv: c.volatility,
                    type: 'call',
                });
            }
        }
    }
    for (const [expiryKey, strikes] of Object.entries(putMap)) {
        const expiry = expiryKey.split(':')[0];
        const daysToExp = Math.max(1, Math.round((new Date(expiry) - new Date()) / 86400000));
        for (const [strike, contracts] of Object.entries(strikes)) {
            const c = contracts[0] || {};
            if (c.volatility != null && c.volatility > 0) {
                surface.push({
                    expiry, daysToExp,
                    strike: parseFloat(strike),
                    moneyness: ((parseFloat(strike) / spotPrice) - 1) * 100,
                    iv: c.volatility,
                    type: 'put',
                });
            }
        }
    }
    // Group by expiry for readability
    const byExpiry = {};
    for (const pt of surface) {
        if (!byExpiry[pt.expiry]) byExpiry[pt.expiry] = { expiry: pt.expiry, daysToExp: pt.daysToExp, points: [] };
        byExpiry[pt.expiry].points.push({ strike: pt.strike, moneyness: pt.moneyness, iv: pt.iv, type: pt.type });
    }
    // Sort points within each expiry by strike
    for (const exp of Object.values(byExpiry)) {
        exp.points.sort((a, b) => a.strike - b.strike);
    }
    return {
        analysis: 'vol_surface',
        symbol, spotPrice,
        expirations: Object.values(byExpiry).sort((a, b) => a.daysToExp - b.daysToExp),
        summary: `Volatility surface for ${symbol} at $${spotPrice.toFixed(2)} across ${Object.keys(byExpiry).length} expirations and ${surface.length} strike/expiry points.`,
    };
}

function buildSkew(callMap, putMap, spotPrice, symbol) {
    // Get the nearest expiry and build put IV vs call IV by strike
    const allExpiries = Object.keys(callMap).sort();
    if (allExpiries.length === 0) return { error: 'No call expirations found' };

    const nearExpKey = allExpiries[0];
    const nearExp = nearExpKey.split(':')[0];
    const callStrikes = callMap[nearExpKey] || {};
    const putStrikes  = putMap[nearExpKey]  || putMap[Object.keys(putMap).sort()[0]] || {};

    const skewPoints = [];
    for (const [strike, contracts] of Object.entries(callStrikes)) {
        const c = contracts[0] || {};
        const p = (putStrikes[strike] || [])[0] || {};
        if (c.volatility > 0 || (p.volatility && p.volatility > 0)) {
            skewPoints.push({
                strike: parseFloat(strike),
                moneyness: ((parseFloat(strike) / spotPrice) - 1) * 100,
                callIV: c.volatility || null,
                putIV: p.volatility || null,
                skew: (p.volatility && c.volatility) ? p.volatility - c.volatility : null,
            });
        }
    }
    skewPoints.sort((a, b) => a.strike - b.strike);

    const atmIdx = skewPoints.reduce((best, pt, i) => Math.abs(pt.moneyness) < Math.abs(skewPoints[best].moneyness) ? i : best, 0);
    const atmIV = skewPoints[atmIdx];
    const otmPut25 = skewPoints.find(p => p.moneyness <= -5 && p.putIV);
    const otmCall25 = skewPoints.find(p => p.moneyness >= 5 && p.callIV);

    return {
        analysis: 'skew',
        symbol, spotPrice, expiry: nearExp,
        points: skewPoints,
        summary: {
            atmIV: atmIV?.callIV || atmIV?.putIV,
            otmPutIV: otmPut25?.putIV,
            otmCallIV: otmCall25?.callIV,
            putCallSkew: otmPut25 && atmIV ? (otmPut25.putIV - (atmIV.callIV || atmIV.putIV)).toFixed(2) + '%' : 'N/A',
            skewDirection: otmPut25 && atmIV && otmPut25.putIV > (atmIV.callIV || 0) ? 'Negative skew (puts more expensive — typical)' : 'Positive/flat skew',
        },
    };
}

function buildMaxPain(callMap, putMap, spotPrice, symbol) {
    const nearExpKey = Object.keys(callMap).sort()[0];
    if (!nearExpKey) return { error: 'No expirations found' };
    const nearExp = nearExpKey.split(':')[0];

    const callStrikes = callMap[nearExpKey] || {};
    const putStrikes  = putMap[nearExpKey] || putMap[Object.keys(putMap).sort()[0]] || {};

    const allStrikeSet = new Set([...Object.keys(callStrikes), ...Object.keys(putStrikes)]);
    const allStrikes = [...allStrikeSet].map(Number).sort((a, b) => a - b);

    // For each potential expiry price, compute total pain (OI x intrinsic value for all options)
    let minPain = Infinity, maxPainStrike = 0;
    const painByStrike = [];

    for (const testPrice of allStrikes) {
        let totalPain = 0;
        for (const [strike, contracts] of Object.entries(callStrikes)) {
            const s = parseFloat(strike);
            const oi = (contracts[0]?.openInterest || 0);
            if (testPrice > s) totalPain += (testPrice - s) * oi * 100;
        }
        for (const [strike, contracts] of Object.entries(putStrikes)) {
            const s = parseFloat(strike);
            const oi = (contracts[0]?.openInterest || 0);
            if (testPrice < s) totalPain += (s - testPrice) * oi * 100;
        }
        painByStrike.push({ strike: testPrice, totalPain });
        if (totalPain < minPain) { minPain = totalPain; maxPainStrike = testPrice; }
    }

    return {
        analysis: 'max_pain',
        symbol, spotPrice, expiry: nearExp,
        maxPainStrike,
        distanceFromSpot: ((maxPainStrike / spotPrice - 1) * 100).toFixed(2) + '%',
        direction: maxPainStrike > spotPrice ? 'above current price' : maxPainStrike < spotPrice ? 'below current price' : 'at current price',
        topStrikes: painByStrike.sort((a, b) => a.totalPain - b.totalPain).slice(0, 5),
    };
}

function buildPutCallRatio(callMap, putMap, symbol) {
    let totalCallOI = 0, totalPutOI = 0, totalCallVol = 0, totalPutVol = 0;
    for (const strikes of Object.values(callMap)) {
        for (const contracts of Object.values(strikes)) {
            const c = contracts[0] || {};
            totalCallOI  += c.openInterest  || 0;
            totalCallVol += c.totalVolume   || 0;
        }
    }
    for (const strikes of Object.values(putMap)) {
        for (const contracts of Object.values(strikes)) {
            const c = contracts[0] || {};
            totalPutOI  += c.openInterest  || 0;
            totalPutVol += c.totalVolume   || 0;
        }
    }
    const oiRatio  = totalCallOI > 0 ? (totalPutOI / totalCallOI) : null;
    const volRatio = totalCallVol > 0 ? (totalPutVol / totalCallVol) : null;

    return {
        analysis: 'put_call_ratio',
        symbol,
        openInterest: { calls: totalCallOI, puts: totalPutOI, ratio: oiRatio ? oiRatio.toFixed(3) : null },
        volume: { calls: totalCallVol, puts: totalPutVol, ratio: volRatio ? volRatio.toFixed(3) : null },
        interpretation: oiRatio > 1 ? 'Bearish bias (more put OI)' : oiRatio < 0.7 ? 'Bullish bias (more call OI)' : 'Neutral',
    };
}

function buildChainSummary(callMap, putMap, spotPrice, symbol) {
    const pcr = buildPutCallRatio(callMap, putMap, symbol);
    const mp = buildMaxPain(callMap, putMap, spotPrice, symbol);
    const sk = buildSkew(callMap, putMap, spotPrice, symbol);

    return {
        analysis: 'summary',
        symbol, spotPrice,
        maxPain: { strike: mp.maxPainStrike, distance: mp.distanceFromSpot },
        putCallRatio: pcr,
        skew: sk.summary,
        expirationCount: Object.keys(callMap).length,
    };
}

// ── manage_watchlist ───────────────────────────────────────────────────

function manageWatchlist(params) {
    switch (params.action) {
        case 'add':
            if (!params.symbol) return { error: 'symbol required for add' };
            return addToWatchlist(params.symbol, params.note || '');
        case 'remove':
            if (!params.symbol) return { error: 'symbol required for remove' };
            return removeFromWatchlist(params.symbol);
        case 'list':
            return { items: getWatchlist() };
        default:
            return { error: `Unknown action: ${params.action}` };
    }
}
