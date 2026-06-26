// ============================================================
// Interactive Brokers Client Portal API Client
// Server-only: used by Next.js API routes
// ============================================================

import { getDecryptedKey } from './credentialStore.js';

const DEFAULT_BASE_URL = 'https://localhost:5000/v1/api';

export const BROKER_INFO = {
  id: 'ibkr',
  name: 'Interactive Brokers',
  type: 'full-service',
  authType: 'session-gateway',
  sandboxAvailable: true,
};

// --- Helpers ---

function getBaseUrl() {
  const customUrl = getDecryptedKey('brokerKeys', 'ibkr', 'gatewayUrl');
  return customUrl || process.env.IBKR_GATEWAY_URL || DEFAULT_BASE_URL;
}

async function ibkrFetch(endpoint, options = {}) {
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${endpoint}`;

  const response = await fetch(url, {
    ...options,
    method: options.method || 'GET',
    headers: {
      'Accept': 'application/json',
      ...(options.method && options.method !== 'GET'
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...options.headers,
    },
    // IB Gateway uses self-signed certs on localhost
    ...(baseUrl.includes('localhost') ? { rejectUnauthorized: false } : {}),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`IBKR API ${response.status}: ${errBody}`);
  }

  return response.json();
}

// --- Public API ---

/**
 * Check if IB Gateway is reachable and session is active.
 */
export async function getIBKRStatus() {
  try {
    const data = await ibkrFetch('/iserver/auth/status');
    return {
      connected: data.authenticated === true,
      competing: data.competing || false,
      message: data.message || null,
    };
  } catch (err) {
    console.warn('[IBKR] Status check failed:', err.message);
    return { connected: false, competing: false, message: err.message };
  }
}

/**
 * Fetch all portfolio accounts.
 * Returns array of { accountId, accountTitle, accountType }.
 */
export async function getIBKRAccounts() {
  try {
    const data = await ibkrFetch('/portfolio/accounts');
    if (!Array.isArray(data)) return [];

    return data.map((acct) => ({
      accountId: acct.id || acct.accountId,
      accountTitle: acct.accountTitle || acct.desc || acct.id,
      accountType: acct.type || 'unknown',
      currency: acct.currency || 'USD',
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn('[IBKR] Failed to fetch accounts:', err.message);
    return [];
  }
}

/**
 * Fetch positions for a specific account.
 * @param {string} accountId - The IB account ID
 * Returns array of normalized position objects.
 */
export async function getIBKRPositions(accountId) {
  try {
    const data = await ibkrFetch(`/portfolio/${accountId}/positions/0`);
    if (!Array.isArray(data)) return [];

    return data.map((pos) => ({
      symbol: pos.ticker || pos.contractDesc || pos.conid?.toString(),
      conid: pos.conid,
      quantity: pos.position || 0,
      averageCost: pos.avgCost || 0,
      marketValue: pos.mktValue || 0,
      unrealizedPnL: pos.unrealizedPnl || 0,
      realizedPnL: pos.realizedPnl || 0,
      currency: pos.currency || 'USD',
      assetClass: pos.assetClass || 'STK',
      accountId,
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn(`[IBKR] Failed to fetch positions for ${accountId}:`, err.message);
    return [];
  }
}

/**
 * Fetch market data snapshots for given symbols.
 * @param {string[]} symbols - Array of symbols (conids for IBKR)
 * Returns array of quote objects.
 */
export async function getIBKRQuotes(symbols) {
  try {
    if (!symbols || symbols.length === 0) return [];

    // IBKR snapshot endpoint uses conids; if we have symbols, we need to search first
    const conids = symbols.join(',');
    const data = await ibkrFetch(`/iserver/marketdata/snapshot?conids=${conids}&fields=31,84,85,86,88`);
    if (!Array.isArray(data)) return [];

    return data.map((snap) => ({
      conid: snap.conid,
      symbol: snap['55'] || snap.conid?.toString(),
      lastPrice: snap['31'] || null,
      bid: snap['84'] || null,
      ask: snap['85'] || null,
      volume: snap['87'] || null,
      change: snap['82'] || null,
      brokerId: BROKER_INFO.id,
    }));
  } catch (err) {
    console.warn('[IBKR] Failed to fetch quotes:', err.message);
    return [];
  }
}

/**
 * Fetch balances for a specific account.
 * @param {string} accountId
 */
export async function getIBKRBalances(accountId) {
  try {
    const data = await ibkrFetch(`/portfolio/${accountId}/ledger`);
    if (!data) return null;

    // Ledger returns currency-keyed balances; consolidate under BASE
    const base = data.BASE || data.USD || Object.values(data)[0] || {};
    return {
      accountId,
      totalValue: base.netliquidationvalue || base.stockmarketvalue || 0,
      cashBalance: base.cashbalance || 0,
      buyingPower: base.buyingpower || 0,
      marketValue: base.stockmarketvalue || 0,
      currency: base.currency || 'USD',
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    };
  } catch (err) {
    console.warn(`[IBKR] Failed to fetch balances for ${accountId}:`, err.message);
    return null;
  }
}
