// ============================================================
// TradeStation API Client — OAuth 2.0
// Server-only: used by Next.js API routes
// ============================================================

import { cookies } from 'next/headers';
import crypto from 'crypto';
import { getDecryptedKey } from './credentialStore.js';

const BASE_URL = 'https://api.tradestation.com/v3';
const TOKEN_URL = 'https://signin.tradestation.com/oauth/token';
const AUTH_URL = 'https://signin.tradestation.com/authorize';

const COOKIE_NAME = 'tradestation_tokens';
const ENCRYPTION_ALGO = 'aes-256-gcm';

export const BROKER_INFO = {
  id: 'tradestation',
  name: 'TradeStation',
  type: 'active-trader',
  authType: 'oauth2',
  sandboxAvailable: true,
};

// --- Encryption helpers (same pattern as schwabServer) ---

function getEncryptionKey() {
  const secret = process.env.TRADESTATION_CLIENT_SECRET
    || getDecryptedKey('brokerKeys', 'tradestation', 'clientSecret')
    || 'fallback-dev-key-32chars-long!!';
  return crypto.scryptSync(secret, 'tradestation-plasma-salt', 32);
}

function encrypt(text) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ENCRYPTION_ALGO, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

function decrypt(encryptedText) {
  const key = getEncryptionKey();
  const [ivHex, authTagHex, encrypted] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const decipher = crypto.createDecipheriv(ENCRYPTION_ALGO, key, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// --- Token cookie management ---

export async function getTokens() {
  try {
    const cookieStore = await cookies();
    const tokenCookie = cookieStore.get(COOKIE_NAME);
    if (!tokenCookie) return null;

    return JSON.parse(decrypt(tokenCookie.value));
  } catch (err) {
    console.warn('[TradeStation] Cookie decrypt failed:', err.message);
    return null;
  }
}

export async function setTokens(tokens) {
  const cookieStore = await cookies();
  const encrypted = encrypt(JSON.stringify(tokens));
  const isHttps = process.env.NODE_ENV === 'production' || process.env.HTTPS === 'true';
  cookieStore.set(COOKIE_NAME, encrypted, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearTokens() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

// --- OAuth URL builders ---

function getClientCredentials() {
  const clientId = getDecryptedKey('brokerKeys', 'tradestation', 'clientId')
    || process.env.TRADESTATION_CLIENT_ID;
  const clientSecret = getDecryptedKey('brokerKeys', 'tradestation', 'clientSecret')
    || process.env.TRADESTATION_CLIENT_SECRET;
  return { clientId, clientSecret };
}

export function getAuthorizationUrl() {
  const { clientId } = getClientCredentials();
  const redirectUri = process.env.TRADESTATION_CALLBACK_URL || `${process.env.NEXT_PUBLIC_BASE_URL}/api/tradestation/callback`;

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    audience: 'https://api.tradestation.com',
    scope: 'openid profile MarketData ReadAccount Trade',
  });

  return `${AUTH_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code) {
  const { clientId, clientSecret } = getClientCredentials();
  const redirectUri = process.env.TRADESTATION_CALLBACK_URL || `${process.env.NEXT_PUBLIC_BASE_URL}/api/tradestation/callback`;

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`TradeStation token exchange failed (${response.status}): ${err}`);
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    scope: data.scope,
  };
}

export async function refreshAccessToken(refreshToken) {
  const { clientId, clientSecret } = getClientCredentials();

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`TradeStation token refresh failed (${response.status}): ${err}`);
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
    scope: data.scope,
  };
}

// --- API fetch wrapper with auto-refresh ---

async function tradeStationFetch(endpoint, options = {}) {
  let tokens = await getTokens();
  if (!tokens) throw new Error('Not authenticated with TradeStation');

  // Auto-refresh if expired or about to expire
  if (Date.now() > tokens.expiresAt - 60_000) {
    try {
      tokens = await refreshAccessToken(tokens.refreshToken);
      await setTokens(tokens);
    } catch (err) {
      await clearTokens();
      throw new Error('TradeStation session expired. Please re-authenticate.');
    }
  }

  const url = `${BASE_URL}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();

  const response = await fetch(url, {
    ...options,
    method,
    headers: {
      'Authorization': `Bearer ${tokens.accessToken}`,
      'Accept': 'application/json',
      ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  // If 401, try one more refresh
  if (response.status === 401) {
    try {
      tokens = await refreshAccessToken(tokens.refreshToken);
      await setTokens(tokens);
      const retryResponse = await fetch(url, {
        ...options,
        method,
        headers: {
          'Authorization': `Bearer ${tokens.accessToken}`,
          'Accept': 'application/json',
          ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
      });
      if (!retryResponse.ok) {
        const errBody = await retryResponse.text();
        throw new Error(`TradeStation API ${retryResponse.status}: ${errBody}`);
      }
      return retryResponse.json();
    } catch {
      await clearTokens();
      throw new Error('TradeStation session expired. Please re-authenticate.');
    }
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`TradeStation API (${response.status}): ${errBody}`);
  }

  return response.json();
}

// --- Public API ---

/**
 * Check connection status.
 */
export async function getTradeStationStatus() {
  try {
    const tokens = await getTokens();
    if (!tokens) return { connected: false, message: 'No active session' };

    // Validate by fetching accounts
    const data = await tradeStationFetch('/brokerage/accounts');
    const accounts = data.Accounts || [];
    return {
      connected: true,
      accountCount: accounts.length,
      expiresAt: tokens.expiresAt,
    };
  } catch (err) {
    console.warn('[TradeStation] Status check failed:', err.message);
    return { connected: false, message: err.message };
  }
}

/**
 * Fetch all brokerage accounts.
 */
export async function getTradeStationAccounts() {
  try {
    const data = await tradeStationFetch('/brokerage/accounts');
    const accounts = data.Accounts || [];

    return accounts.map((acct) => ({
      accountId: acct.AccountID,
      accountTitle: acct.Alias || acct.DisplayName || acct.AccountID,
      accountType: acct.AccountType || 'unknown',
      currency: acct.Currency || 'USD',
      status: acct.Status || 'Active',
      dayTradingQualified: acct.DayTradingQualified || false,
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn('[TradeStation] Failed to fetch accounts:', err.message);
    return [];
  }
}

/**
 * Fetch positions for a specific account.
 * @param {string} accountId
 */
export async function getTradeStationPositions(accountId) {
  try {
    const data = await tradeStationFetch(`/brokerage/accounts/${accountId}/positions`);
    const positions = data.Positions || [];

    return positions.map((pos) => ({
      symbol: pos.Symbol,
      quantity: pos.Quantity || 0,
      averageCost: pos.AveragePrice || 0,
      marketValue: pos.MarketValue || 0,
      currentPrice: pos.Last || 0,
      unrealizedPnL: pos.UnrealizedProfitLoss || 0,
      unrealizedPnLPct: pos.UnrealizedProfitLossPercent || 0,
      totalCost: pos.TotalCost || 0,
      instrumentType: pos.AssetType || 'STOCK',
      expirationDate: pos.ExpirationDate || null,
      strikePrice: pos.StrikePrice || null,
      optionType: pos.OptionType || null,
      currency: pos.Currency || 'USD',
      accountId,
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn(`[TradeStation] Failed to fetch positions for ${accountId}:`, err.message);
    return [];
  }
}

/**
 * Fetch balances for a specific account.
 * @param {string} accountId
 */
export async function getTradeStationBalances(accountId) {
  try {
    const data = await tradeStationFetch(`/brokerage/accounts/${accountId}/balances`);
    const bal = data.Balances?.[0] || data;

    return {
      accountId,
      totalValue: bal.Equity || bal.AccountBalance || 0,
      cashBalance: bal.CashBalance || 0,
      buyingPower: bal.BuyingPower || 0,
      marketValue: bal.MarketValue || 0,
      dayTradingBuyingPower: bal.DayTradingBuyingPower || 0,
      unrealizedPnL: bal.UnrealizedProfitLoss || 0,
      currency: bal.Currency || 'USD',
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    };
  } catch (err) {
    console.warn(`[TradeStation] Failed to fetch balances for ${accountId}:`, err.message);
    return null;
  }
}

/**
 * Fetch quotes for symbols.
 * @param {string[]} symbols
 */
export async function getTradeStationQuotes(symbols) {
  try {
    if (!symbols || symbols.length === 0) return [];

    const symbolList = symbols.join(',');
    const data = await tradeStationFetch(`/marketdata/quotes/${symbolList}`);
    const quotes = data.Quotes || [];

    return quotes.map((q) => ({
      symbol: q.Symbol,
      lastPrice: q.Last || null,
      bid: q.Bid || null,
      ask: q.Ask || null,
      volume: q.Volume || null,
      change: q.NetChange || null,
      changePct: q.NetChangePct || null,
      high: q.High || null,
      low: q.Low || null,
      open: q.Open || null,
      close: q.PreviousClose || null,
      brokerId: BROKER_INFO.id,
    }));
  } catch (err) {
    console.warn('[TradeStation] Failed to fetch quotes:', err.message);
    return [];
  }
}
