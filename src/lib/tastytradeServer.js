// ============================================================
// Tastytrade REST API Client
// Server-only: used by Next.js API routes
// ============================================================

import { getDecryptedKey } from './credentialStore.js';

const PROD_BASE_URL = 'https://api.tastyworks.com';
const SANDBOX_BASE_URL = 'https://api.cert.tastyworks.com';

export const BROKER_INFO = {
  id: 'tastytrade',
  name: 'Tastytrade',
  type: 'options-focused',
  authType: 'session-token',
  sandboxAvailable: true,
};

// --- In-memory session ---

let sessionToken = null;
let sessionExpiry = 0;

function getBaseUrl() {
  const useSandbox = process.env.TASTYTRADE_SANDBOX === 'true';
  return useSandbox ? SANDBOX_BASE_URL : PROD_BASE_URL;
}

// --- Auth ---

async function authenticate() {
  const username = getDecryptedKey('brokerKeys', 'tastytrade', 'username');
  const password = getDecryptedKey('brokerKeys', 'tastytrade', 'password');

  if (!username || !password) {
    console.warn('[Tastytrade] No credentials configured');
    return null;
  }

  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(`${baseUrl}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: username,
        password: password,
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.warn('[Tastytrade] Authentication failed:', response.status, errBody);
      return null;
    }

    const data = await response.json();
    sessionToken = data.data?.['session-token'] || data['session-token'];
    // Sessions typically last 24 hours
    sessionExpiry = Date.now() + 23 * 60 * 60 * 1000;
    return sessionToken;
  } catch (err) {
    console.warn('[Tastytrade] Authentication error:', err.message);
    return null;
  }
}

async function getSessionToken() {
  if (sessionToken && Date.now() < sessionExpiry) {
    return sessionToken;
  }
  return authenticate();
}

async function tastyFetch(endpoint, options = {}) {
  const token = await getSessionToken();
  if (!token) throw new Error('Not authenticated with Tastytrade');

  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${endpoint}`;

  const response = await fetch(url, {
    ...options,
    method: options.method || 'GET',
    headers: {
      'Authorization': token,
      'Accept': 'application/json',
      ...(options.method && options.method !== 'GET'
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...options.headers,
    },
  });

  if (response.status === 401) {
    // Token expired, try re-auth once
    sessionToken = null;
    const newToken = await authenticate();
    if (!newToken) throw new Error('Tastytrade re-auth failed');

    const retryResponse = await fetch(url, {
      ...options,
      method: options.method || 'GET',
      headers: {
        'Authorization': newToken,
        'Accept': 'application/json',
        ...options.headers,
      },
    });

    if (!retryResponse.ok) {
      const errBody = await retryResponse.text();
      throw new Error(`Tastytrade API ${retryResponse.status}: ${errBody}`);
    }
    return retryResponse.json();
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Tastytrade API ${response.status}: ${errBody}`);
  }

  return response.json();
}

// --- Public API ---

/**
 * Check connection status.
 */
export async function getTastytradeStatus() {
  try {
    const token = await getSessionToken();
    if (!token) return { connected: false, message: 'No credentials or auth failed' };

    // Validate session by fetching customer info
    const data = await tastyFetch('/customers/me');
    return {
      connected: true,
      customerId: data.data?.id || null,
      email: data.data?.email || null,
    };
  } catch (err) {
    console.warn('[Tastytrade] Status check failed:', err.message);
    return { connected: false, message: err.message };
  }
}

/**
 * Fetch all accounts for the authenticated customer.
 */
export async function getTastytradeAccounts() {
  try {
    const data = await tastyFetch('/customers/me/accounts');
    const items = data.data?.items || [];

    return items.map((item) => {
      const acct = item.account || item;
      return {
        accountId: acct['account-number'] || acct.accountNumber,
        accountTitle: acct.nickname || acct['account-number'],
        accountType: acct['account-type-name'] || acct.accountTypeName || 'unknown',
        currency: 'USD',
        marginOrCash: acct['margin-or-cash'] || 'Cash',
        brokerId: BROKER_INFO.id,
        brokerName: BROKER_INFO.name,
      };
    });
  } catch (err) {
    console.warn('[Tastytrade] Failed to fetch accounts:', err.message);
    return [];
  }
}

/**
 * Fetch positions for a specific account.
 * @param {string} accountNumber
 */
export async function getTastytradePositions(accountNumber) {
  try {
    const data = await tastyFetch(`/accounts/${accountNumber}/positions`);
    const items = data.data?.items || [];

    return items.map((pos) => ({
      symbol: pos.symbol || pos['underlying-symbol'],
      quantity: pos.quantity || pos['quantity-direction'] === 'Long'
        ? Math.abs(pos.quantity)
        : -Math.abs(pos.quantity),
      averageCost: pos['average-open-price'] || pos.averageOpenPrice || 0,
      marketValue: pos['close-price'] ? pos['close-price'] * (pos.quantity || 0) : 0,
      unrealizedPnL: pos['unrealized-day-gain'] || 0,
      instrumentType: pos['instrument-type'] || 'Equity',
      expirationDate: pos['expires-at'] || null,
      strikePrice: pos['strike-price'] || null,
      optionType: pos['option-type'] || null,
      currency: 'USD',
      accountId: accountNumber,
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn(`[Tastytrade] Failed to fetch positions for ${accountNumber}:`, err.message);
    return [];
  }
}

/**
 * Fetch balances for a specific account.
 * @param {string} accountNumber
 */
export async function getTastytradeBalances(accountNumber) {
  try {
    const data = await tastyFetch(`/accounts/${accountNumber}/balances`);
    const bal = data.data || {};

    return {
      accountId: accountNumber,
      totalValue: bal['net-liquidating-value'] || bal.netLiquidatingValue || 0,
      cashBalance: bal['cash-balance'] || bal.cashBalance || 0,
      buyingPower: bal['derivative-buying-power'] || bal['equity-buying-power'] || 0,
      marketValue: bal['equity-value'] || 0,
      maintenanceRequirement: bal['maintenance-requirement'] || 0,
      currency: 'USD',
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    };
  } catch (err) {
    console.warn(`[Tastytrade] Failed to fetch balances for ${accountNumber}:`, err.message);
    return null;
  }
}

/**
 * Fetch option chain or quote data for symbols.
 * @param {string[]} symbols
 */
export async function getTastytradeQuotes(symbols) {
  try {
    if (!symbols || symbols.length === 0) return [];

    const results = [];
    for (const symbol of symbols) {
      try {
        const data = await tastyFetch(`/market-data/chains/${symbol}`);
        results.push({
          symbol,
          data: data.data || data,
          brokerId: BROKER_INFO.id,
        });
      } catch (err) {
        console.warn(`[Tastytrade] Failed to fetch quote for ${symbol}:`, err.message);
      }
    }
    return results;
  } catch (err) {
    console.warn('[Tastytrade] Failed to fetch quotes:', err.message);
    return [];
  }
}
