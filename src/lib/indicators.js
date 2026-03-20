/**
 * indicators.js — compute SMA, EMA, Bollinger Bands from candle arrays.
 * Each candle: { time, open, high, low, close, volume }
 */

/** Simple Moving Average */
export function sma(candles, period) {
    const result = [];
    for (let i = period - 1; i < candles.length; i++) {
        const slice = candles.slice(i - period + 1, i + 1);
        const avg = slice.reduce((s, c) => s + c.close, 0) / period;
        result.push({ time: candles[i].time, value: avg });
    }
    return result;
}

/** Exponential Moving Average */
export function ema(candles, period) {
    if (candles.length < period) return [];
    const k = 2 / (period + 1);
    let emaPrev = candles.slice(0, period).reduce((s, c) => s + c.close, 0) / period;
    const result = [{ time: candles[period - 1].time, value: emaPrev }];
    for (let i = period; i < candles.length; i++) {
        emaPrev = candles[i].close * k + emaPrev * (1 - k);
        result.push({ time: candles[i].time, value: emaPrev });
    }
    return result;
}

/** Bollinger Bands — returns { upper, middle, lower } arrays */
export function bollingerBands(candles, period = 20, stdDevMult = 2) {
    const middle = sma(candles, period);
    const upper = [], lower = [];
    for (let i = period - 1; i < candles.length; i++) {
        const slice = candles.slice(i - period + 1, i + 1);
        const avg = slice.reduce((s, c) => s + c.close, 0) / period;
        const variance = slice.reduce((s, c) => s + Math.pow(c.close - avg, 2), 0) / period;
        const sd = Math.sqrt(variance);
        upper.push({ time: candles[i].time, value: avg + stdDevMult * sd });
        lower.push({ time: candles[i].time, value: avg - stdDevMult * sd });
    }
    return { upper, middle, lower };
}
