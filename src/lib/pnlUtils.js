/**
 * FIFO-based P&L computation from Schwab transaction history.
 *
 * Schwab instruction values:
 *   BUY / BUY_TO_OPEN   → opening a long position
 *   SELL_TO_OPEN        → opening a short option (premium received)
 *   SELL / SELL_TO_CLOSE → closing a long position (proceeds received)
 *   BUY_TO_CLOSE        → closing a short option (premium paid back)
 */

const OPEN_LONG  = new Set(['BUY', 'BUY_TO_OPEN']);
const OPEN_SHORT = new Set(['SELL_TO_OPEN']);
const CLOSE_LONG = new Set(['SELL', 'SELL_TO_CLOSE']);
const CLOSE_SHORT= new Set(['BUY_TO_CLOSE']);

function multiplierFor(assetType) {
    if (assetType === 'OPTION')  return 100;
    if (assetType === 'FUTURE')  return 50;   // ES/NQ default; adjust if needed
    return 1;
}

function isOptionsOrFutures(assetType) {
    return assetType === 'OPTION' || assetType === 'FUTURE';
}

/**
 * Returns realized P&L breakdown from a transactions array.
 * {
 *   equity, options, futures,
 *   ltcg, stcg,
 *   total
 * }
 */
export function computeRealizedPnl(transactions) {
    const longLots  = {};   // symbol → [{qty, price, dateMs, assetType}]
    const shortLots = {};   // symbol → [{qty, price, dateMs, assetType}]

    const result = { equity: 0, options: 0, futures: 0, ltcg: 0, stcg: 0, total: 0 };

    const sorted = [...transactions].sort(
        (a, b) => +new Date(a.tradeDate || a.transactionDate)
                - +new Date(b.tradeDate || b.transactionDate)
    );

    for (const tx of sorted) {
        const txMs = +new Date(tx.tradeDate || tx.transactionDate);

        // Support both raw Schwab shape (transferItems[].instrument) and our store shape (legs[])
        const items = tx.transferItems || tx.legs || [];
        for (const item of items) {
            const inst  = item.instrument || {};
            // In our store format, symbol/assetType are directly on the item
            const sym   = inst.symbol || item.symbol;
            if (!sym) continue;

            const assetType = inst.assetType || item.assetType || 'EQUITY';
            const instr     = (item.instruction || '').toUpperCase();
            const qty       = Math.abs(item.amount  || 0);
            const price     = Math.abs(item.price   || 0);
            const mult      = multiplierFor(assetType);

            if (!qty || !price) continue;

            if (OPEN_LONG.has(instr)) {
                (longLots[sym] = longLots[sym] || []).push({ qty, price, dateMs: txMs, assetType });

            } else if (OPEN_SHORT.has(instr)) {
                (shortLots[sym] = shortLots[sym] || []).push({ qty, price, dateMs: txMs, assetType });

            } else if (CLOSE_LONG.has(instr)) {
                let rem = qty;
                const lots = longLots[sym] || [];
                while (rem > 0 && lots.length > 0) {
                    const lot  = lots[0];
                    const used = Math.min(rem, lot.qty);
                    const pnl  = (price - lot.price) * used * mult;
                    const days = (txMs - lot.dateMs) / 86_400_000;
                    _accumulate(result, lot.assetType, pnl, days);
                    lot.qty -= used; rem -= used;
                    if (lot.qty <= 0) lots.shift();
                }

            } else if (CLOSE_SHORT.has(instr)) {
                let rem = qty;
                const lots = shortLots[sym] || [];
                while (rem > 0 && lots.length > 0) {
                    const lot  = lots[0];
                    const used = Math.min(rem, lot.qty);
                    // short P&L = premium received − premium paid back
                    const pnl  = (lot.price - price) * used * mult;
                    const days = (txMs - lot.dateMs) / 86_400_000;
                    _accumulate(result, lot.assetType, pnl, days);
                    lot.qty -= used; rem -= used;
                    if (lot.qty <= 0) lots.shift();
                }
            }
        }
    }

    result.total = result.equity + result.options + result.futures;
    return result;
}

function _accumulate(result, assetType, pnl, days) {
    if (assetType === 'EQUITY')  result.equity  += pnl;
    else if (assetType === 'OPTION')  result.options += pnl;
    else if (assetType === 'FUTURE')  result.futures += pnl;

    // Section 1256 contracts (futures, broad-based index options like SPX/NDX/RUT):
    //   60% LTCG / 40% STCG regardless of holding period
    if (assetType === 'FUTURE') {
        result.ltcg += pnl * 0.6;
        result.stcg += pnl * 0.4;
    } else if (assetType === 'EQUITY' && days > 365) {
        result.ltcg += pnl;
    } else {
        // All equity options are STCG; equities held < 1 year are STCG
        result.stcg += pnl;
    }
}

/**
 * Compute daily realized P&L time-series using FIFO matching.
 * Returns [{ date: 'YYYY-MM-DD', pnl: number, cumulative: number }] sorted ascending.
 */
export function computeDailyRealizedPnl(transactions) {
    const longLots  = {};
    const shortLots = {};
    const dailyMap  = {};  // 'YYYY-MM-DD' → number

    const sorted = [...transactions].sort(
        (a, b) => +new Date(a.tradeDate || a.transactionDate)
                - +new Date(b.tradeDate || b.transactionDate)
    );

    for (const tx of sorted) {
        const txMs  = +new Date(tx.tradeDate || tx.transactionDate);
        const dateKey = (tx.tradeDate || tx.transactionDate || '').split('T')[0];
        if (!dateKey) continue;

        const items = tx.transferItems || tx.legs || [];
        for (const item of items) {
            const inst  = item.instrument || {};
            const sym   = inst.symbol || item.symbol;
            if (!sym) continue;

            const assetType = inst.assetType || item.assetType || 'EQUITY';
            const instr     = (item.instruction || '').toUpperCase();
            const qty       = Math.abs(item.amount || 0);
            const price     = Math.abs(item.price  || 0);
            const mult      = multiplierFor(assetType);

            if (!qty || !price) continue;

            if (OPEN_LONG.has(instr)) {
                (longLots[sym] = longLots[sym] || []).push({ qty, price, dateMs: txMs, assetType });
            } else if (OPEN_SHORT.has(instr)) {
                (shortLots[sym] = shortLots[sym] || []).push({ qty, price, dateMs: txMs, assetType });
            } else if (CLOSE_LONG.has(instr)) {
                let rem = qty;
                const lots = longLots[sym] || [];
                while (rem > 0 && lots.length > 0) {
                    const lot = lots[0];
                    const used = Math.min(rem, lot.qty);
                    const pnl  = (price - lot.price) * used * mult;
                    dailyMap[dateKey] = (dailyMap[dateKey] || 0) + pnl;
                    lot.qty -= used; rem -= used;
                    if (lot.qty <= 0) lots.shift();
                }
            } else if (CLOSE_SHORT.has(instr)) {
                let rem = qty;
                const lots = shortLots[sym] || [];
                while (rem > 0 && lots.length > 0) {
                    const lot = lots[0];
                    const used = Math.min(rem, lot.qty);
                    const pnl  = (lot.price - price) * used * mult;
                    dailyMap[dateKey] = (dailyMap[dateKey] || 0) + pnl;
                    lot.qty -= used; rem -= used;
                    if (lot.qty <= 0) lots.shift();
                }
            }
        }
    }

    // Convert to sorted array with running cumulative
    const days = Object.keys(dailyMap).sort();
    let cum = 0;
    return days.map(date => {
        cum += dailyMap[date];
        return { date, pnl: Math.round(dailyMap[date] * 100) / 100, cumulative: Math.round(cum * 100) / 100 };
    });
}

/**
 * Returns unrealized P&L from open positions.
 * {
 *   total, equity, options, futures
 * }
 */
export function computeUnrealizedPnl(positions) {
    const result = { total: 0, equity: 0, options: 0, futures: 0 };

    for (const pos of positions) {
        const assetType = pos.instrument?.assetType || 'EQUITY';
        const isShort   = (pos.shortQuantity || 0) > 0;
        const qty       = pos.longQuantity || pos.shortQuantity || 0;
        const mult      = multiplierFor(assetType);
        const costBasis = (pos.averagePrice || 0) * qty * mult;
        const mv        = pos.marketValue || 0;

        // Schwab stores short option marketValue as a negative number (a liability).
        // Unrealized for short = costBasis received − |current value|
        const unrealized = isShort ? (costBasis + mv) : (mv - costBasis);

        result.total += unrealized;
        if (assetType === 'EQUITY')       result.equity  += unrealized;
        else if (assetType === 'OPTION')  result.options += unrealized;
        else if (assetType === 'FUTURE')  result.futures += unrealized;
    }

    return result;
}

/**
 * Filter transactions to the current calendar year (YTD).
 */
export function filterYtd(transactions) {
    const ytdStart = new Date(new Date().getFullYear(), 0, 1).getTime();
    return transactions.filter(tx =>
        +new Date(tx.tradeDate || tx.transactionDate) >= ytdStart
    );
}
