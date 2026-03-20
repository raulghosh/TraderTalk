/**
 * contextBuilder.js — assembles rich context for the AI chatbot.
 *
 * Context layers:
 * 1. DB Schema docs (static) — tells the LLM what data is available
 * 2. Portfolio snapshot (live from Schwab)
 * 3. Recent trades with metadata (from local store, joined with metadata by date)
 * 4. Today's macro regime (from metadata enricher)
 * 5. Historical macro snapshots (keyed by date, for trade context)
 */

import { readTrades } from './tradeStore.js';
import path from 'path';
import fs from 'fs';

export function getSchemaDoc() {
    return `## TraderTalk Data Model

### trades table (local store: data/trades.json)
Each trade = one atomic Schwab order
Fields:
- id: string (Schwab activityId — unique)
- tradeDate: ISO8601 datetime (when executed)
- netAmount: number (positive = credit received, negative = debit paid)
- totalFees: number
- type: string (TRADE, DIVIDEND, etc.)
- description: string
- legs: array of {
    symbol: string (OSI format for options, e.g. "SPX   260117C05250000"),
    instruction: BUY|SELL|BUY_TO_OPEN|SELL_TO_OPEN|BUY_TO_CLOSE|SELL_TO_CLOSE,
    amount: number (quantity),
    price: number (per share/contract),
    assetType: EQUITY|OPTION|FUTURE,
    underlyingSymbol: string (e.g. "SPX", "AAPL")
  }
- strategyIds: array of strategy IDs this trade belongs to
- tags: array of string tags

### strategies table (local store: data/strategies.json)
Fields:
- id: string
- name: string (e.g. "SPX Iron Condor 1")
- type: string (Iron Condor|Put Spread|Call Spread|Strangle|Butterfly|Long Call|Short Put|etc.)
- status: open|closed|rolled
- positionSymbols: array of current open position symbols
- openTradeIds: array of trade IDs that opened this strategy
- closeTradeIds: array of trade IDs that closed this strategy
- rolledToId: string (ID of the strategy this was rolled into)

### metadata table (local store: data/metadata.json)
Keyed by date string (YYYY-MM-DD). Each entry:
- vixClose: number
- vixRegime: low|normal|elevated|crisis
- vixTermStructure: contango|backwardation|unknown
- fedFundsRate: number (%)
- rateRegime: rising|falling|flat|unknown
- yieldSpread10s2s: number (10Y-2Y spread in %)
- yieldCurve: inverted|flat|steep|unknown
- breakevenInflation: number (%)
- inflationRegime: rising|falling|stable|unknown
- hySpread: number (HY credit spread in %)
- creditStress: low|moderate|high|extreme|unknown
- tradingSession: pre_market|regular|after_hours|overnight
- daysToMonthlyOpex: number
- isMonthlyOpex: boolean
- quadWitching: boolean
- isFomcDay: boolean
- fomcProximity: number (days until/since last FOMC)
- isCpiDay: boolean
- isNfpDay: boolean
- dayOfWeek: 0-6
- enrichedAt: ISO8601

### Joining guide
- Join trades to metadata by: trades.tradeDate.split('T')[0] = metadata key (YYYY-MM-DD)
- This gives you: trade P&L in context of VIX regime, FOMC proximity, rates, etc.`;
}

export async function buildTradeContext(limit = 30) {
    const store = readTrades();
    const allTrades = store.trades || [];
    const trades = allTrades.slice(0, limit);

    // Load metadata file once
    let metaAll = {};
    try {
        const metaFile = path.join(process.cwd(), 'data', 'metadata.json');
        if (fs.existsSync(metaFile)) {
            metaAll = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        }
    } catch {}

    // Attach matching date metadata to each trade
    const tradesWithMeta = trades.map(t => {
        const dateKey = t.tradeDate ? t.tradeDate.split('T')[0] : null;
        const meta = dateKey && metaAll[dateKey] ? metaAll[dateKey] : (t.meta || null);
        return { ...t, meta };
    });

    const dateRange =
        tradesWithMeta.length > 0
            ? {
                  from: tradesWithMeta[tradesWithMeta.length - 1]?.tradeDate?.split('T')[0] || null,
                  to: tradesWithMeta[0]?.tradeDate?.split('T')[0] || null,
              }
            : { from: null, to: null };

    return {
        trades: tradesWithMeta,
        tradeCount: allTrades.length,
        dateRange,
    };
}

export async function buildFullContext(positions = [], accountInfo = null) {
    const { trades, tradeCount, dateRange } = await buildTradeContext(50);
    const todayStr = new Date().toISOString().split('T')[0];

    // Load today's metadata
    let todayMeta = null;
    try {
        const metaFile = path.join(process.cwd(), 'data', 'metadata.json');
        if (fs.existsSync(metaFile)) {
            const all = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
            todayMeta = all[todayStr] || null;
        }
    } catch {}

    return {
        schemaDoc: getSchemaDoc(),
        today: todayStr,
        todayMacro: todayMeta,
        portfolio: accountInfo
            ? {
                  equity: accountInfo.equity,
                  cash: accountInfo.cashBalance,
                  longValue: accountInfo.longMarketValue,
                  shortValue: accountInfo.shortMarketValue,
              }
            : null,
        openPositions: positions.map(p => ({
            symbol: p.symbol || p.instrument?.symbol,
            description: p.description || p.instrument?.description,
            type: p.type || p.instrument?.assetType,
            qty: p.quantity || p.longQuantity || -(p.shortQuantity || 0),
            avgPrice: p.avgPrice || p.averagePrice,
            marketValue: p.marketValue,
            dayPnl: p.dayPnl || p.currentDayProfitLoss,
        })),
        recentTrades: trades.map(t => ({
            date: t.tradeDate?.split('T')[0],
            time: t.tradeDate?.split('T')[1]?.substring(0, 5),
            description: t.description,
            netAmount: t.netAmount,
            legs: t.legs?.map(l => ({
                symbol: l.underlyingSymbol || l.symbol,
                instruction: l.instruction,
                qty: l.amount,
                price: l.price,
                assetType: l.assetType,
            })),
            meta: t.meta
                ? {
                      vix: t.meta.vixClose,
                      vixRegime: t.meta.vixRegime,
                      rateRegime: t.meta.rateRegime,
                      fedRate: t.meta.fedFundsRate,
                      yieldCurve: t.meta.yieldCurve,
                      daysToOpex: t.meta.daysToMonthlyOpex,
                      isFomcDay: t.meta.isFomcDay,
                      fomcProximity: t.meta.fomcProximity,
                  }
                : null,
        })),
        tradeCount,
        dateRange,
    };
}
