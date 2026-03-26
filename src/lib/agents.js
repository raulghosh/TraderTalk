/**
 * agents.js — Tool functions for the TraderTalk AI chatbot.
 *
 * Each agent function:
 * - Receives structured params from the AI
 * - Executes the task (fetch data, compute, etc.)
 * - Returns a result object that gets injected back into the conversation
 */

import { schwabFetch } from './schwabServer.js';
import { submitPaperOrder, getPaperAccount, getPaperPositions, closePaperPosition } from './alpacaServer.js';
import { addToWatchlist, removeFromWatchlist, getWatchlist } from './watchlistStore.js';
import { createAlert } from './alertStore.js';
import { enrichTimestamp, enrichEventCalendar } from './metadataEnricher.js';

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
        name: 'build_trade',
        description: 'Build an options trade structure. Given a strategy type, underlying symbol, and target DTE, finds the closest expiration, selects strikes based on delta targets, and returns the complete trade with legs, Greeks, max profit/loss, and breakevens. Use this when the user asks to construct, build, or set up a trade like an iron condor, spread, strangle, or single leg.',
        parameters: {
            type: 'object',
            properties: {
                symbol: { type: 'string', description: 'Underlying symbol. For indices: SPX, NDX, RUT ($ prefix added automatically).' },
                strategy: {
                    type: 'string',
                    enum: ['iron_condor', 'call_spread', 'put_spread', 'strangle', 'straddle', 'butterfly', 'single_call', 'single_put'],
                    description: 'Type of options strategy to build',
                },
                targetDTE: { type: 'number', description: 'Target days to expiration. Default 45.' },
                shortDelta: { type: 'number', description: 'Target delta for short strikes (e.g., 0.16 for 16-delta). Default 0.16.' },
                quantity: { type: 'number', description: 'Number of contracts. Default 1.' },
                wingWidth: { type: 'number', description: 'Points between short and long strikes for spreads/condors. If omitted, uses next available strike.' },
            },
            required: ['symbol', 'strategy'],
        },
    },
    {
        name: 'run_backtest',
        description: 'Run a backtest for a trading strategy. Currently in Phase 1 — acknowledges the strategy and returns a structured outline. Full execution with Python backend coming in Phase 2.',
        parameters: {
            type: 'object',
            properties: {
                strategy: { type: 'string', description: 'Natural language description of the trading strategy to backtest' },
                symbol: { type: 'string', description: 'Primary symbol to backtest on' },
                startDate: { type: 'string', description: 'Backtest start date (YYYY-MM-DD). Default 1 year ago.' },
                endDate: { type: 'string', description: 'Backtest end date (YYYY-MM-DD). Default today.' },
                capitalAllocation: { type: 'number', description: 'Starting capital in dollars. Default $100,000.' },
            },
            required: ['strategy', 'symbol'],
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
    {
        name: 'create_alert',
        description: 'Create a price alert for a symbol. Use this when the user says things like "alert me when AAPL hits 200", "notify me if SPY drops below 480", or "set an alert for TSLA above 300". Always use this tool for alert requests — do not just describe an alert, actually create it.',
        parameters: {
            type: 'object',
            properties: {
                symbol: {
                    type: 'string',
                    description: 'Ticker symbol (e.g. AAPL, SPY, $SPX). Do not include $ for ETFs/equities.',
                },
                condition: {
                    type: 'string',
                    enum: ['above', 'below'],
                    description: '"above" = trigger when price reaches or exceeds target; "below" = trigger when price falls to or below target',
                },
                targetPrice: {
                    type: 'number',
                    description: 'The price level that triggers the alert',
                },
                message: {
                    type: 'string',
                    description: 'Optional human-readable note about why this alert was set',
                },
                channels: {
                    type: 'array',
                    items: { type: 'string', enum: ['popup', 'email', 'sms'] },
                    description: 'Notification channels. Default: ["popup"]',
                },
            },
            required: ['symbol', 'condition', 'targetPrice'],
        },
    },
    {
        name: 'get_economic_calendar',
        description: 'Get economic events and earnings calendar for a given date. Returns tier-1 macro events (FOMC, CPI, NFP, PCE), options expiration dates, and earnings for the user\'s open positions. If no date is provided, defaults to today. Use this when the user asks about upcoming events, economic calendar, what\'s happening today, or earnings.',
        parameters: {
            type: 'object',
            properties: {
                date: { type: 'string', description: 'Date in YYYY-MM-DD format. Defaults to today if omitted.' },
            },
        },
    },
    {
        name: 'paper_trade',
        description: 'Submit, view, or manage paper trades on the Alpaca paper trading account. Use this when the user wants to test a trade idea without real money, check their paper portfolio, or simulate entering/exiting a position. Paper trades execute in real market conditions but with simulated funds. IMPORTANT: Always confirm with the user before submitting an order.',
        parameters: {
            type: 'object',
            properties: {
                action: {
                    type: 'string',
                    enum: ['submit', 'view_account', 'view_positions', 'view_orders', 'cancel', 'close_position'],
                    description: 'submit = place a new paper order; view_account = show paper account balance; view_positions = show open paper positions; view_orders = show recent orders; cancel = cancel an order; close_position = market-close a position',
                },
                symbol: { type: 'string', description: 'Required for submit/close_position. Equity ticker e.g. "SPY", "AAPL". Note: Alpaca paper trading is equity/ETF only — not options contracts.' },
                qty: { type: 'number', description: 'Number of shares. Required for submit.' },
                side: { type: 'string', enum: ['buy', 'sell'], description: 'Required for submit.' },
                orderType: { type: 'string', enum: ['market', 'limit', 'stop', 'stop_limit'], description: 'Order type. Default: market.' },
                limitPrice: { type: 'number', description: 'Required for limit and stop_limit orders.' },
                stopPrice: { type: 'number', description: 'Required for stop and stop_limit orders.' },
                timeInForce: { type: 'string', enum: ['day', 'gtc'], description: 'Time in force. Default: day.' },
                orderId: { type: 'string', description: 'Required for cancel action.' },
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
        case 'build_trade':
            return await buildTrade(params);
        case 'run_backtest':
            return runBacktest(params);
        case 'manage_watchlist':
            return manageWatchlist(params);
        case 'create_alert':
            return createAlertTool(params);
        case 'get_economic_calendar':
            return getEconomicCalendar(params, context);
        case 'paper_trade':
            return await executePaperTrade(params);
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

// ── build_trade ──────────────────────────────────────────────────────

async function buildTrade(params) {
    const {
        strategy,
        targetDTE = 45,
        shortDelta = 0.16,
        quantity = 1,
        wingWidth,
    } = params;

    // Normalize symbol
    const rawSym = (params.symbol || '').toUpperCase().trim();
    const symbol = INDEX_MAP[rawSym] || params.symbol;

    try {
        // Fetch the full chain
        const chainData = await schwabFetch(
            `/marketdata/chains?symbol=${encodeURIComponent(symbol)}&contractType=ALL&strikeCount=40`
        );

        if (!chainData || chainData.status === 'FAILED') {
            return { error: `No options chain for ${symbol}. Market may be closed or symbol invalid.` };
        }

        const spotPrice = chainData.underlyingPrice || chainData.underlying?.last || 0;
        const callMap = chainData.callExpDateMap || {};
        const putMap  = chainData.putExpDateMap  || {};

        // Find closest expiry to target DTE
        const expiries = Object.keys(callMap).map(key => {
            const [date, dte] = key.split(':');
            return { key, date, dte: parseInt(dte) || Math.round((new Date(date) - new Date()) / 86400000) };
        }).sort((a, b) => Math.abs(a.dte - targetDTE) - Math.abs(b.dte - targetDTE));

        if (expiries.length === 0) return { error: 'No expirations found in chain data.' };
        const bestExpiry = expiries[0];
        const callStrikes = callMap[bestExpiry.key] || {};
        const putStrikes  = putMap[bestExpiry.key]  || putMap[Object.keys(putMap).sort()[0]] || {};

        // Helper: find strike closest to target delta
        function findByDelta(strikesMap, targetAbsDelta, type = 'call') {
            let best = null, bestDiff = Infinity;
            for (const [strike, contracts] of Object.entries(strikesMap)) {
                const c = contracts[0] || {};
                const d = Math.abs(c.delta || 0);
                const diff = Math.abs(d - targetAbsDelta);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    best = {
                        strike: parseFloat(strike), bid: c.bid || 0, ask: c.ask || 0,
                        mid: ((c.bid || 0) + (c.ask || 0)) / 2,
                        delta: c.delta, gamma: c.gamma, theta: c.theta, vega: c.vega,
                        iv: c.volatility, oi: c.openInterest || 0,
                    };
                }
            }
            return best;
        }

        // Helper: find strike by offset from a base strike
        function findByOffset(strikesMap, baseStrike, offset) {
            const targetStrike = baseStrike + offset;
            let best = null, bestDiff = Infinity;
            for (const [strike, contracts] of Object.entries(strikesMap)) {
                const s = parseFloat(strike);
                const diff = Math.abs(s - targetStrike);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    const c = contracts[0] || {};
                    best = {
                        strike: s, bid: c.bid || 0, ask: c.ask || 0,
                        mid: ((c.bid || 0) + (c.ask || 0)) / 2,
                        delta: c.delta, gamma: c.gamma, theta: c.theta, vega: c.vega,
                        iv: c.volatility, oi: c.openInterest || 0,
                    };
                }
            }
            return best;
        }

        let legs = [];
        let netCredit = 0;
        let maxProfit = 0, maxLoss = 0;
        let breakevens = [];

        const defaultWing = wingWidth || (spotPrice > 1000 ? 50 : spotPrice > 100 ? 5 : 1);

        switch (strategy) {
            case 'iron_condor': {
                const shortPut  = findByDelta(putStrikes,  shortDelta);
                const shortCall = findByDelta(callStrikes, shortDelta);
                const longPut   = shortPut  ? findByOffset(putStrikes,  shortPut.strike,  -defaultWing) : null;
                const longCall  = shortCall ? findByOffset(callStrikes, shortCall.strike,  defaultWing)  : null;
                if (!shortPut || !shortCall || !longPut || !longCall) {
                    return { error: 'Could not find all 4 strikes for iron condor. Try adjusting parameters.' };
                }
                netCredit = (shortPut.mid + shortCall.mid - longPut.mid - longCall.mid) * 100 * quantity;
                const spreadWidth = Math.max(shortCall.strike - longCall.strike, shortPut.strike - longPut.strike) * 100 * quantity;
                maxProfit = netCredit;
                maxLoss = spreadWidth - netCredit;
                breakevens = [
                    (shortPut.strike - netCredit / (100 * quantity)).toFixed(0),
                    (shortCall.strike + netCredit / (100 * quantity)).toFixed(0),
                ];
                legs = [
                    { action: 'BUY',  type: 'PUT',  ...longPut,   qty: quantity },
                    { action: 'SELL', type: 'PUT',  ...shortPut,  qty: quantity },
                    { action: 'SELL', type: 'CALL', ...shortCall, qty: quantity },
                    { action: 'BUY',  type: 'CALL', ...longCall,  qty: quantity },
                ];
                break;
            }
            case 'call_spread': {
                const shortCall = findByDelta(callStrikes, shortDelta);
                const longCall  = shortCall ? findByOffset(callStrikes, shortCall.strike, defaultWing) : null;
                if (!shortCall || !longCall) return { error: 'Could not find strikes for call spread.' };
                netCredit = (shortCall.mid - longCall.mid) * 100 * quantity;
                const spreadW = Math.abs(longCall.strike - shortCall.strike) * 100 * quantity;
                maxProfit = Math.abs(netCredit);
                maxLoss = spreadW - Math.abs(netCredit);
                legs = [
                    { action: 'SELL', type: 'CALL', ...shortCall, qty: quantity },
                    { action: 'BUY',  type: 'CALL', ...longCall,  qty: quantity },
                ];
                break;
            }
            case 'put_spread': {
                const shortPut = findByDelta(putStrikes, shortDelta);
                const longPut  = shortPut ? findByOffset(putStrikes, shortPut.strike, -defaultWing) : null;
                if (!shortPut || !longPut) return { error: 'Could not find strikes for put spread.' };
                netCredit = (shortPut.mid - longPut.mid) * 100 * quantity;
                const spreadW = Math.abs(shortPut.strike - longPut.strike) * 100 * quantity;
                maxProfit = Math.abs(netCredit);
                maxLoss = spreadW - Math.abs(netCredit);
                legs = [
                    { action: 'SELL', type: 'PUT', ...shortPut, qty: quantity },
                    { action: 'BUY',  type: 'PUT', ...longPut,  qty: quantity },
                ];
                break;
            }
            case 'strangle': {
                const shortPut  = findByDelta(putStrikes,  shortDelta);
                const shortCall = findByDelta(callStrikes, shortDelta);
                if (!shortPut || !shortCall) return { error: 'Could not find strikes for strangle.' };
                netCredit = (shortPut.mid + shortCall.mid) * 100 * quantity;
                maxProfit = netCredit;
                maxLoss = null; // Undefined for naked strangle
                breakevens = [
                    (shortPut.strike - netCredit / (100 * quantity)).toFixed(0),
                    (shortCall.strike + netCredit / (100 * quantity)).toFixed(0),
                ];
                legs = [
                    { action: 'SELL', type: 'PUT',  ...shortPut,  qty: quantity },
                    { action: 'SELL', type: 'CALL', ...shortCall, qty: quantity },
                ];
                break;
            }
            case 'straddle': {
                // ATM straddle
                const atmCall = findByDelta(callStrikes, 0.50);
                const atmPut  = atmCall ? findByOffset(putStrikes, atmCall.strike, 0) : null;
                if (!atmCall || !atmPut) return { error: 'Could not find ATM strikes for straddle.' };
                netCredit = (atmCall.mid + atmPut.mid) * 100 * quantity;
                maxProfit = netCredit;
                breakevens = [
                    (atmPut.strike - netCredit / (100 * quantity)).toFixed(0),
                    (atmCall.strike + netCredit / (100 * quantity)).toFixed(0),
                ];
                legs = [
                    { action: 'SELL', type: 'PUT',  ...atmPut,  qty: quantity },
                    { action: 'SELL', type: 'CALL', ...atmCall, qty: quantity },
                ];
                break;
            }
            case 'single_call': {
                const call = findByDelta(callStrikes, shortDelta);
                if (!call) return { error: 'Could not find call at target delta.' };
                netCredit = call.mid * 100 * quantity;
                legs = [{ action: 'SELL', type: 'CALL', ...call, qty: quantity }];
                maxProfit = netCredit;
                break;
            }
            case 'single_put': {
                const put = findByDelta(putStrikes, shortDelta);
                if (!put) return { error: 'Could not find put at target delta.' };
                netCredit = put.mid * 100 * quantity;
                legs = [{ action: 'SELL', type: 'PUT', ...put, qty: quantity }];
                maxProfit = netCredit;
                break;
            }
            default:
                return { error: `Unsupported strategy: ${strategy}` };
        }

        // Aggregate Greeks
        let totalDelta = 0, totalGamma = 0, totalTheta = 0, totalVega = 0;
        for (const leg of legs) {
            const sign = leg.action === 'SELL' ? -1 : 1;
            totalDelta += (leg.delta || 0) * leg.qty * sign;
            totalGamma += (leg.gamma || 0) * leg.qty * sign;
            totalTheta += (leg.theta || 0) * leg.qty * sign * 100;
            totalVega  += (leg.vega  || 0) * leg.qty * sign;
        }

        return {
            trade: {
                strategy: strategy.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
                underlying: symbol,
                spotPrice,
                expiry: bestExpiry.date,
                dte: bestExpiry.dte,
                legs: legs.map(l => ({
                    action: l.action, type: l.type, strike: l.strike,
                    bid: l.bid, ask: l.ask, mid: l.mid?.toFixed(2),
                    delta: l.delta?.toFixed(3), gamma: l.gamma?.toFixed(4),
                    theta: l.theta?.toFixed(3), vega: l.vega?.toFixed(3),
                    iv: l.iv ? `${l.iv.toFixed(1)}%` : null,
                    qty: l.qty,
                })),
                netCredit: netCredit.toFixed(0),
                maxProfit: maxProfit ? maxProfit.toFixed(0) : 'unlimited risk',
                maxLoss: maxLoss != null ? maxLoss.toFixed(0) : 'undefined (naked)',
                breakevens,
                greeks: {
                    delta: totalDelta.toFixed(3),
                    gamma: totalGamma.toFixed(4),
                    thetaPerDay: `$${totalTheta.toFixed(2)}`,
                    vega: totalVega.toFixed(3),
                },
            },
            note: 'This is a proposed trade structure. Review strikes and quantities before placing any order.',
        };
    } catch (err) {
        return { error: `Failed to build trade: ${err.message}` };
    }
}

// ── run_backtest (Phase 1 — skeleton) ────────────────────────────────
// Phase 2 will add a Python sidecar for actual backtesting execution.
// Architecture: POST /api/backtest with strategy spec → Python subprocess
// using vectorbt or custom engine → returns equity curve + metrics.

function runBacktest(params) {
    const {
        strategy,
        symbol,
        startDate = new Date(Date.now() - 365 * 86400000).toISOString().split('T')[0],
        endDate = new Date().toISOString().split('T')[0],
        capitalAllocation = 100000,
    } = params;

    return {
        status: 'phase1_preview',
        message: `Backtesting engine is in development (Phase 1). Here's what I understood from your request:`,
        parsedStrategy: {
            description: strategy,
            symbol: symbol.toUpperCase(),
            period: `${startDate} to ${endDate}`,
            startingCapital: `$${capitalAllocation.toLocaleString()}`,
        },
        plannedMetrics: [
            'Total Return (%)',
            'CAGR (%)',
            'Sharpe Ratio',
            'Max Drawdown (%)',
            'Win Rate (%)',
            'Profit Factor',
            'Average Trade P&L',
            'Number of Trades',
        ],
        plannedOutputs: [
            'Equity curve chart',
            'Drawdown chart',
            'Monthly returns heatmap',
            'Trade log with entry/exit dates',
        ],
        roadmap: 'Phase 2 will include a Python execution environment (vectorbt) with sandboxed strategy code generation. The AI agent will translate your natural language strategy into deterministic Python code, execute it against historical data, and return full performance analytics.',
    };
}

// ── create_alert ───────────────────────────────────────────────────────

function createAlertTool(params) {
    try {
        const alert = createAlert({
            type:        'price',
            symbol:      params.symbol,
            condition:   params.condition,
            targetPrice: params.targetPrice,
            message:     params.message || null,
            channels:    params.channels || ['popup'],
            createdFrom: 'chat',
        });
        return {
            ...alert,
            confirmation: `✅ Alert created: ${alert.symbol} ${alert.condition} $${alert.targetPrice}. You'll be notified via ${alert.channels.join(', ')}.`,
        };
    } catch (err) {
        return { error: `Failed to create alert: ${err.message}` };
    }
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

// ── get_economic_calendar ─────────────────────────────────────────────

// Tier-1 event release times (Eastern Time)
const EVENT_TIMES = {
    CPI:  '08:30 ET',
    NFP:  '08:30 ET',
    PCE:  '08:30 ET',
    FOMC: '14:00 ET (decision), 14:30 ET (press conference)',
};

function getEconomicCalendar(params, context) {
    const today   = new Date();
    const dateStr = params.date || today.toISOString().split('T')[0];

    const cal       = enrichEventCalendar(dateStr);
    const timestamp = enrichTimestamp(dateStr);

    // Build detailed events list with times
    const events = [];

    if (cal.isFomcDay)  events.push({ name: 'FOMC Rate Decision',    time: EVENT_TIMES.FOMC, tier: 1, impact: 'Very High — rates, forward guidance' });
    if (cal.isCpiDay)   events.push({ name: 'CPI Report',            time: EVENT_TIMES.CPI,  tier: 1, impact: 'High — inflation gauge, Fed policy signal' });
    if (cal.isNfpDay)   events.push({ name: 'Non-Farm Payrolls',     time: EVENT_TIMES.NFP,  tier: 1, impact: 'High — labor market, Fed reaction function' });
    if (cal.isPceDay)   events.push({ name: 'PCE Price Index',       time: EVENT_TIMES.PCE,  tier: 1, impact: 'High — Fed\'s preferred inflation measure' });

    // Options-related events
    if (timestamp.isMonthlyOpex)  events.push({ name: 'Monthly Options Expiration', time: 'Market close',   tier: 2, impact: 'Elevated — pin risk, gamma exposure' });
    if (timestamp.isWeeklyOpex)   events.push({ name: 'Weekly Options Expiration',  time: 'Market close',   tier: 3, impact: 'Moderate — 0DTE flows, gamma scalping' });
    if (timestamp.isVixExpiry)    events.push({ name: 'VIX Futures Expiration',     time: '08:00 ET',       tier: 2, impact: 'Elevated — VIX settlement, term structure reset' });
    if (timestamp.quadWitching)   events.push({ name: 'Quad Witching',              time: 'Market close',   tier: 1, impact: 'Very High — massive volume, rebalancing flows' });

    // FOMC proximity
    let fomcNote = null;
    if (cal.fomcProximity != null && cal.fomcProximity > 0 && cal.fomcProximity <= 3) {
        fomcNote = `FOMC meeting in ${cal.fomcProximity} day${cal.fomcProximity > 1 ? 's' : ''} — vol compression likely before, expansion after`;
    }

    // Earnings for open positions (context.positions from tradeContext)
    const earningsForPositions = [];
    const positions = context?.positions || context?.openPositions || [];
    const positionSymbols = [...new Set(positions.map(p => p.underlyingSymbol || p.underlying || p.symbol).filter(Boolean))];

    if (timestamp.earningsSeason && positionSymbols.length > 0) {
        earningsForPositions.push({
            note: `Earnings season is active. You hold positions in: ${positionSymbols.join(', ')}. Check individual earnings dates with your broker.`,
            symbols: positionSymbols,
        });
    }

    return {
        date: dateStr,
        dayOfWeek: timestamp.dayOfWeek,
        events,
        hasHighImpactEvent: cal.hasHighImpactEvent || timestamp.quadWitching,
        fomcNote,
        optionsContext: {
            daysToMonthlyOpex: timestamp.daysToMonthlyOpex,
            daysToWeeklyOpex:  timestamp.daysToWeeklyOpex,
            daysToVixExpiry:   timestamp.daysToVixExpiry,
            isMonthEnd:        timestamp.isMonthEnd,
            isQuarterEnd:      timestamp.isQuarterEnd,
        },
        earningsSeason: timestamp.earningsSeason,
        earningsForPositions,
    };
}

// ── paper_trade ────────────────────────────────────────────────────────

async function executePaperTrade(params) {
    const { action } = params;

    try {
        if (action === 'view_account') {
            const acct = await getPaperAccount();
            return {
                account: {
                    equity:         parseFloat(acct.equity)          || 0,
                    cash:           parseFloat(acct.cash)            || 0,
                    buyingPower:    parseFloat(acct.buying_power)    || 0,
                    portfolioValue: parseFloat(acct.portfolio_value) || 0,
                    status:         acct.status,
                },
                note: 'This is your Alpaca paper trading account (simulated funds, real market conditions).',
            };
        }

        if (action === 'view_positions') {
            const positions = await getPaperPositions();
            if (!positions || positions.length === 0) {
                return { positions: [], note: 'No open paper positions.' };
            }
            return {
                positions: positions.map(p => ({
                    symbol:          p.symbol,
                    qty:             parseFloat(p.qty)            || 0,
                    side:            p.side,
                    avgEntryPrice:   parseFloat(p.avg_entry_price) || 0,
                    currentPrice:    parseFloat(p.current_price)   || 0,
                    marketValue:     parseFloat(p.market_value)    || 0,
                    unrealizedPl:    parseFloat(p.unrealized_pl)   || 0,
                    unrealizedPlPct: parseFloat(p.unrealized_plpc) * 100 || 0,
                })),
                note: 'Paper positions — simulated only, not real trades.',
            };
        }

        if (action === 'submit') {
            const { symbol, qty, side, orderType = 'market', limitPrice, stopPrice, timeInForce = 'day' } = params;
            if (!symbol || !qty || !side) {
                return { error: 'symbol, qty, and side are required for submit action.' };
            }

            const order = {
                symbol:        symbol.toUpperCase(),
                qty:           String(qty),
                side,
                type:          orderType,
                time_in_force: timeInForce,
                ...(limitPrice ? { limit_price: String(limitPrice) } : {}),
                ...(stopPrice  ? { stop_price:  String(stopPrice)  } : {}),
            };

            const result = await submitPaperOrder(order);
            return {
                success:     true,
                orderId:     result.id,
                symbol:      result.symbol,
                qty:         result.qty,
                side:        result.side,
                type:        result.type,
                status:      result.status,
                submittedAt: result.submitted_at,
                note: '⚠️ This is a PAPER trade — simulated funds only, no real money involved.',
            };
        }

        if (action === 'close_position') {
            const { symbol } = params;
            if (!symbol) return { error: 'symbol is required for close_position action.' };
            const result = await closePaperPosition(symbol);
            return {
                success: true,
                symbol,
                orderId: result.id || null,
                note: `Closing paper position in ${symbol} at market price.`,
            };
        }

        return { error: `Unknown paper_trade action: ${action}` };
    } catch (err) {
        return { error: `Paper trade failed: ${err.message}` };
    }
}
