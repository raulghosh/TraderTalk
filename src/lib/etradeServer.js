// ============================================================
// E*TRADE (Morgan Stanley) API Client — OAuth 1.0a
// Server-only: used by Next.js API routes
// ============================================================

import crypto from 'crypto';
import { getDecryptedKey } from './credentialStore.js';

const PROD_BASE_URL = 'https://api.etrade.com/v1';
const SANDBOX_BASE_URL = 'https://apisb.etrade.com/v1';
const OAUTH_BASE_URL = 'https://api.etrade.com/oauth';

export const BROKER_INFO = {
  id: 'etrade',
  name: 'E*TRADE (Morgan Stanley)',
  type: 'full-service',
  authType: 'oauth1.0a',
  sandboxAvailable: true,
};

// --- In-memory token store ---

let oauthTokens = {
  accessToken: null,
  accessTokenSecret: null,
  expiresAt: 0,
};

function getBaseUrl() {
  const useSandbox = process.env.ETRADE_SANDBOX === 'true';
  return useSandbox ? SANDBOX_BASE_URL : PROD_BASE_URL;
}

function getConsumerCredentials() {
  const consumerKey = getDecryptedKey('brokerKeys', 'etrade', 'consumerKey');
  const consumerSecret = getDecryptedKey('brokerKeys', 'etrade', 'consumerSecret');
  return { consumerKey, consumerSecret };
}

// --- OAuth 1.0a signature helpers ---

function percentEncode(str) {
  return encodeURIComponent(str)
    .replace(/!/g, '%21')
    .replace(/\*/g, '%2A')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
}

function generateNonce() {
  return crypto.randomBytes(16).toString('hex');
}

function generateTimestamp() {
  return Math.floor(Date.now() / 1000).toString();
}

function buildSignatureBaseString(method, url, params) {
  const sortedParams = Object.keys(params)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(params[key])}`)
    .join('&');

  return `${method.toUpperCase()}&${percentEncode(url)}&${percentEncode(sortedParams)}`;
}

function signRequest(method, url, params, consumerSecret, tokenSecret = '') {
  const baseString = buildSignatureBaseString(method, url, params);
  const signingKey = `${percentEncode(consumerSecret)}&${percentEncode(tokenSecret)}`;
  return crypto.createHmac('sha1', signingKey).update(baseString).digest('base64');
}

function buildAuthHeader(params) {
  const parts = Object.keys(params)
    .filter((key) => key.startsWith('oauth_'))
    .sort()
    .map((key) => `${percentEncode(key)}="${percentEncode(params[key])}"`)
    .join(', ');
  return `OAuth ${parts}`;
}

// --- OAuth 1.0a Flow ---

/**
 * Step 1: Get request token.
 * Returns { requestToken, requestTokenSecret, authorizeUrl }.
 */
export async function getRequestToken(callbackUrl) {
  const { consumerKey, consumerSecret } = getConsumerCredentials();
  if (!consumerKey || !consumerSecret) {
    console.warn('[E*TRADE] No consumer credentials configured');
    return null;
  }

  const url = `${OAUTH_BASE_URL}/request_token`;
  const oauthParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: generateNonce(),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: generateTimestamp(),
    oauth_version: '1.0',
    oauth_callback: callbackUrl || 'oob',
  };

  oauthParams.oauth_signature = signRequest('GET', url, oauthParams, consumerSecret);

  try {
    const response = await fetch(`${url}?${new URLSearchParams(oauthParams)}`, {
      method: 'GET',
      headers: { 'Authorization': buildAuthHeader(oauthParams) },
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.warn('[E*TRADE] Request token failed:', response.status, errBody);
      return null;
    }

    const body = await response.text();
    const parsed = new URLSearchParams(body);

    return {
      requestToken: parsed.get('oauth_token'),
      requestTokenSecret: parsed.get('oauth_token_secret'),
      authorizeUrl: `https://us.etrade.com/e/t/etws/authorize?key=${consumerKey}&token=${parsed.get('oauth_token')}`,
    };
  } catch (err) {
    console.warn('[E*TRADE] Request token error:', err.message);
    return null;
  }
}

/**
 * Step 2: Exchange verifier for access token.
 */
export async function exchangeVerifierForAccessToken(requestToken, requestTokenSecret, verifier) {
  const { consumerKey, consumerSecret } = getConsumerCredentials();
  if (!consumerKey || !consumerSecret) return null;

  const url = `${OAUTH_BASE_URL}/access_token`;
  const oauthParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: generateNonce(),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: generateTimestamp(),
    oauth_version: '1.0',
    oauth_token: requestToken,
    oauth_verifier: verifier,
  };

  oauthParams.oauth_signature = signRequest('GET', url, oauthParams, consumerSecret, requestTokenSecret);

  try {
    const response = await fetch(`${url}?${new URLSearchParams(oauthParams)}`, {
      method: 'GET',
      headers: { 'Authorization': buildAuthHeader(oauthParams) },
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.warn('[E*TRADE] Access token failed:', response.status, errBody);
      return null;
    }

    const body = await response.text();
    const parsed = new URLSearchParams(body);

    oauthTokens = {
      accessToken: parsed.get('oauth_token'),
      accessTokenSecret: parsed.get('oauth_token_secret'),
      expiresAt: Date.now() + 24 * 60 * 60 * 1000, // Midnight ET typically
    };

    return oauthTokens;
  } catch (err) {
    console.warn('[E*TRADE] Access token exchange error:', err.message);
    return null;
  }
}

/**
 * Make a signed request to the E*TRADE API.
 */
async function etradeFetch(endpoint, options = {}) {
  const { consumerKey, consumerSecret } = getConsumerCredentials();
  if (!consumerKey || !consumerSecret) throw new Error('E*TRADE consumer credentials not configured');
  if (!oauthTokens.accessToken) throw new Error('Not authenticated with E*TRADE');

  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();

  const oauthParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: generateNonce(),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: generateTimestamp(),
    oauth_version: '1.0',
    oauth_token: oauthTokens.accessToken,
  };

  oauthParams.oauth_signature = signRequest(
    method, url, oauthParams, consumerSecret, oauthTokens.accessTokenSecret
  );

  const response = await fetch(url, {
    ...options,
    method,
    headers: {
      'Authorization': buildAuthHeader(oauthParams),
      'Accept': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`E*TRADE API ${response.status}: ${errBody}`);
  }

  return response.json();
}

// --- Public API ---

/**
 * Check connection status.
 */
export async function getETradeStatus() {
  try {
    if (!oauthTokens.accessToken || Date.now() > oauthTokens.expiresAt) {
      return { connected: false, message: 'No active session' };
    }

    // Validate by fetching account list
    const data = await etradeFetch('/accounts/list');
    const accounts = data.AccountListResponse?.Accounts?.Account || [];
    return {
      connected: true,
      accountCount: accounts.length,
    };
  } catch (err) {
    console.warn('[E*TRADE] Status check failed:', err.message);
    return { connected: false, message: err.message };
  }
}

/**
 * Fetch all accounts.
 */
export async function getETradeAccounts() {
  try {
    const data = await etradeFetch('/accounts/list');
    const accounts = data.AccountListResponse?.Accounts?.Account || [];

    return accounts.map((acct) => ({
      accountId: acct.accountIdKey,
      accountTitle: acct.accountDesc || acct.accountName || acct.accountIdKey,
      accountType: acct.accountType || 'unknown',
      institutionType: acct.institutionType || 'BROKERAGE',
      accountStatus: acct.accountStatus || 'ACTIVE',
      currency: 'USD',
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn('[E*TRADE] Failed to fetch accounts:', err.message);
    return [];
  }
}

/**
 * Fetch positions for a specific account.
 * @param {string} accountIdKey
 */
export async function getETradePositions(accountIdKey) {
  try {
    const data = await etradeFetch(`/accounts/${accountIdKey}/portfolio`);
    const positions = data.PortfolioResponse?.AccountPortfolio?.[0]?.Position || [];

    return positions.map((pos) => ({
      symbol: pos.symbolDescription || pos.Product?.symbol,
      quantity: pos.quantity || 0,
      averageCost: pos.costPerShare || pos.pricePaid || 0,
      marketValue: pos.marketValue || 0,
      currentPrice: pos.Quick?.lastTrade || 0,
      unrealizedPnL: pos.totalGain || 0,
      unrealizedPnLPct: pos.totalGainPct || 0,
      instrumentType: pos.Product?.securityType || 'EQ',
      expirationDate: pos.Product?.expiryDate || null,
      strikePrice: pos.Product?.strikePrice || null,
      optionType: pos.Product?.callPut || null,
      currency: 'USD',
      accountId: accountIdKey,
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    }));
  } catch (err) {
    console.warn(`[E*TRADE] Failed to fetch positions for ${accountIdKey}:`, err.message);
    return [];
  }
}

/**
 * Fetch balances for a specific account.
 * @param {string} accountIdKey
 */
export async function getETradeBalances(accountIdKey) {
  try {
    const data = await etradeFetch(`/accounts/${accountIdKey}/balance?instType=BROKERAGE&realTimeNAV=true`);
    const bal = data.BalanceResponse || {};
    const computed = bal.Computed || {};

    return {
      accountId: accountIdKey,
      totalValue: computed.RealTimeValues?.totalAccountValue || computed.accountBalance || 0,
      cashBalance: computed.cashBalance || computed.cashAvailableForInvestment || 0,
      buyingPower: computed.cashBuyingPower || 0,
      marketValue: computed.RealTimeValues?.netMv || 0,
      marginBuyingPower: computed.marginBuyingPower || 0,
      currency: 'USD',
      brokerId: BROKER_INFO.id,
      brokerName: BROKER_INFO.name,
    };
  } catch (err) {
    console.warn(`[E*TRADE] Failed to fetch balances for ${accountIdKey}:`, err.message);
    return null;
  }
}

/**
 * Fetch quotes for symbols.
 * @param {string[]} symbols
 */
export async function getETradeQuotes(symbols) {
  try {
    if (!symbols || symbols.length === 0) return [];

    // E*TRADE accepts comma-separated symbols (max 25 per request)
    const chunks = [];
    for (let i = 0; i < symbols.length; i += 25) {
      chunks.push(symbols.slice(i, i + 25));
    }

    const results = [];
    for (const chunk of chunks) {
      const symbolList = chunk.join(',');
      const data = await etradeFetch(`/market/quote/${symbolList}`);
      const quotes = data.QuoteResponse?.QuoteData || [];

      for (const q of quotes) {
        results.push({
          symbol: q.Product?.symbol || q.symbol,
          lastPrice: q.All?.lastTrade || q.Intraday?.lastTrade || null,
          bid: q.All?.bid || null,
          ask: q.All?.ask || null,
          volume: q.All?.totalVolume || null,
          change: q.All?.changeClose || null,
          changePct: q.All?.changeClosePercentage || null,
          brokerId: BROKER_INFO.id,
        });
      }
    }

    return results;
  } catch (err) {
    console.warn('[E*TRADE] Failed to fetch quotes:', err.message);
    return [];
  }
}
