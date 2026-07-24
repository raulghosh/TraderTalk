/**
 * alpacaServer.js — Alpaca Markets API client
 *
 * Uses Paper Trading credentials (ALPACA_API_KEY_PAPER / ALPACA_SECRET).
 * - Market data comes from data.alpaca.markets (same for paper + live accounts)
 * - Paper trading operations use paper-api.alpaca.markets
 *
 * No OAuth needed — simple API key / secret headers.
 */

const ALPACA_DATA_BASE  = 'https://data.alpaca.markets';
const ALPACA_PAPER_BASE = 'https://paper-api.alpaca.markets';

function getHeaders() {
    const key    = process.env.ALPACA_API_KEY_PAPER;
    const secret = process.env.ALPACA_SECRET;

    if (!key || !secret) {
        throw new Error('Alpaca credentials not configured (ALPACA_API_KEY_PAPER / ALPACA_SECRET missing)');
    }

    return {
        'APCA-API-KEY-ID':     key,
        'APCA-API-SECRET-KEY': secret,
        'Accept':              'application/json',
    };
}

// ── Generic fetch helpers ─────────────────────────────────────────────────

export async function alpacaDataFetch(path, params = {}) {
    const url = new URL(`${ALPACA_DATA_BASE}${path}`);
    Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });

    const res = await fetch(url.toString(), { headers: getHeaders() });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`Alpaca data API error (${res.status}): ${body}`);
    }
    return res.json();
}

export async function alpacaPaperFetch(path, options = {}) {
    const url = `${ALPACA_PAPER_BASE}${path}`;
    const method = options.method || 'GET';

    const res = await fetch(url, {
        method,
        headers: {
            ...getHeaders(),
            ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });

    if (!res.ok) {
        const body = await res.text();
        throw new Error(`Alpaca paper API error (${res.status}): ${body}`);
    }

    // 204 No Content (e.g. cancel order)
    if (res.status === 204) return { success: true };
    return res.json();
}

// ── Market Data helpers ───────────────────────────────────────────────────

/**
 * Fetch historical daily bars for a symbol.
 * Returns array of { t, o, h, l, c, v } candles.
 *
 * @param {string} symbol  - e.g. "SPY", "AAPL"
 * @param {string} start   - ISO date string e.g. "2020-01-01"
 * @param {string} end     - ISO date string e.g. "2025-12-31" (defaults to today)
 * @param {string} timeframe - "1Day", "1Hour", "30Min", "15Min" etc.
 */
export async function fetchBars(symbol, { start, end, timeframe = '1Day', limit = 10000 } = {}) {
    const params = {
        timeframe,
        start: start || new Date(Date.now() - 5 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        end:   end   || new Date().toISOString().split('T')[0],
        limit,
        adjustment: 'split',
        feed: 'iex',
    };

    let allBars = [];
    let nextPageToken = null;

    // Handle pagination (Alpaca paginates at 1000 bars per page for intraday)
    do {
        if (nextPageToken) params.page_token = nextPageToken;
        const data = await alpacaDataFetch(`/v2/stocks/${encodeURIComponent(symbol)}/bars`, params);
        allBars = allBars.concat(data.bars || []);
        nextPageToken = data.next_page_token;
    } while (nextPageToken && allBars.length < 50000);

    return allBars;
}

/**
 * Fetch latest snapshot (quote + trade + daily bar) for one or more symbols.
 * @param {string|string[]} symbols
 */
export async function fetchSnapshots(symbols) {
    const syms = Array.isArray(symbols) ? symbols : [symbols];
    const data = await alpacaDataFetch('/v2/stocks/snapshots', {
        symbols: syms.join(','),
        feed: 'iex',
    });
    return data; // { AAPL: { latestTrade, latestQuote, minuteBar, dailyBar, ... }, ... }
}

/**
 * Fetch options snapshot (chain) for an underlying symbol.
 * Returns strikes with Greeks, IV, bid/ask, OI.
 * @param {string} underlying - e.g. "SPY", "AAPL" (no $ prefix for Alpaca)
 * @param {object} opts
 */
export async function fetchOptionsSnapshot(underlying, {
    expirationDateGte,
    expirationDateLte,
    strikePrice,
    type,        // 'call' | 'put'
    limit = 500,
} = {}) {
    const params = { limit, feed: 'indicative' };
    if (expirationDateGte) params.expiration_date_gte = expirationDateGte;
    if (expirationDateLte) params.expiration_date_lte = expirationDateLte;
    if (strikePrice) params.strike_price_gte = strikePrice;
    if (type) params.type = type;

    let allSnapshots = {};
    let nextPageToken = null;

    do {
        if (nextPageToken) params.page_token = nextPageToken;
        const data = await alpacaDataFetch(
            `/v1beta1/options/snapshots/${encodeURIComponent(underlying)}`,
            params
        );
        Object.assign(allSnapshots, data.snapshots || {});
        nextPageToken = data.next_page_token;
    } while (nextPageToken && Object.keys(allSnapshots).length < 2000);

    return allSnapshots;
}

// ── Paper Trading helpers ─────────────────────────────────────────────────

export async function getPaperAccount() {
    return alpacaPaperFetch('/v2/account');
}

export async function getPaperPositions() {
    return alpacaPaperFetch('/v2/positions');
}

export async function getPaperOrders({ status = 'all', limit = 50 } = {}) {
    return alpacaPaperFetch(`/v2/orders?status=${status}&limit=${limit}&direction=desc`);
}

/**
 * Submit a paper order.
 * @param {object} order
 * @param {string} order.symbol
 * @param {number} order.qty
 * @param {'buy'|'sell'} order.side
 * @param {'market'|'limit'|'stop'|'stop_limit'} order.type
 * @param {'day'|'gtc'|'ioc'|'fok'} order.time_in_force
 * @param {number} [order.limit_price]
 * @param {string} [order.client_order_id]
 */
export async function submitPaperOrder(order) {
    return alpacaPaperFetch('/v2/orders', {
        method: 'POST',
        body: order,
    });
}

export async function cancelPaperOrder(orderId) {
    return alpacaPaperFetch(`/v2/orders/${orderId}`, { method: 'DELETE' });
}

export async function cancelAllPaperOrders() {
    return alpacaPaperFetch('/v2/orders', { method: 'DELETE' });
}

/**
 * Close a paper position (market order).
 * @param {string} symbol
 */
export async function closePaperPosition(symbol) {
    return alpacaPaperFetch(`/v2/positions/${encodeURIComponent(symbol)}`, { method: 'DELETE' });
}
