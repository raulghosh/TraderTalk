// ============================================================
// Schwab Server Utility — Token Management & API Proxy
// Server-only: used by Next.js API routes
// ============================================================

import { cookies } from 'next/headers';
import crypto from 'crypto';

const SCHWAB_AUTH_URL = 'https://api.schwabapi.com/v1/oauth/authorize';
const SCHWAB_TOKEN_URL = 'https://api.schwabapi.com/v1/oauth/token';
const SCHWAB_TRADER_BASE = 'https://api.schwabapi.com/trader/v1';
const SCHWAB_MARKET_BASE = 'https://api.schwabapi.com/marketdata/v1';

const COOKIE_NAME = 'schwab_tokens';
const ENCRYPTION_ALGO = 'aes-256-gcm';

// --- Encryption helpers ---

function getEncryptionKey() {
  const secret = process.env.SCHWAB_APP_SECRET || 'fallback-dev-key-32chars-long!!';
  return crypto.scryptSync(secret, 'schwab-plasma-salt', 32);
}

export function encrypt(text) {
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
  const cookieStore = await cookies();
  const tokenCookie = cookieStore.get(COOKIE_NAME);
  if (!tokenCookie) {
    console.log('[Auth] No schwab_tokens cookie found');
    return null;
  }
  try {
    const parsed = JSON.parse(decrypt(tokenCookie.value));
    console.log('[Auth] Token decrypted OK — accessToken:', parsed.accessToken?.substring(0, 12) + '...');
    return parsed;
  } catch (err) {
    console.error('[Auth] Cookie decrypt FAILED:', err.message, '— cookie length:', tokenCookie.value?.length);
    return null;
  }
}

export async function setTokens(tokens) {
  const cookieStore = await cookies();
  const encrypted = encrypt(JSON.stringify(tokens));
  // secure: true whenever HTTPS is active (--experimental-https dev or production)
  const isHttps = process.env.NODE_ENV === 'production' || process.env.HTTPS === 'true';
  cookieStore.set(COOKIE_NAME, encrypted, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days (refresh token lifetime)
  });
}

export async function clearTokens() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

// --- OAuth URL builders ---

export function getAuthorizationUrl() {
  const params = new URLSearchParams({
    client_id: process.env.SCHWAB_APP_KEY,
    redirect_uri: process.env.SCHWAB_CALLBACK_URL,
    response_type: 'code',
    scope: 'api',
  });
  return `${SCHWAB_AUTH_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code) {
  const credentials = Buffer.from(
    `${process.env.SCHWAB_APP_KEY}:${process.env.SCHWAB_APP_SECRET}`
  ).toString('base64');

  const response = await fetch(SCHWAB_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.SCHWAB_CALLBACK_URL,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Token exchange failed (${response.status}): ${err}`);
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
  const credentials = Buffer.from(
    `${process.env.SCHWAB_APP_KEY}:${process.env.SCHWAB_APP_SECRET}`
  ).toString('base64');

  const response = await fetch(SCHWAB_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Token refresh failed (${response.status}): ${err}`);
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
    scope: data.scope,
  };
}

// --- Schwab API fetch wrapper with auto-refresh ---

export async function schwabFetch(endpoint, options = {}) {
  let tokens = await getTokens();
  if (!tokens) throw new Error('Not authenticated with Schwab');

  // Auto-refresh if expired or about to expire (within 60s)
  if (Date.now() > tokens.expiresAt - 60_000) {
    try {
      tokens = await refreshAccessToken(tokens.refreshToken);
      await setTokens(tokens);
    } catch (err) {
      await clearTokens();
      throw new Error('Session expired. Please re-authenticate with Schwab.');
    }
  }

  const isMarketData = endpoint.startsWith('/marketdata');
  const baseUrl = isMarketData ? SCHWAB_MARKET_BASE : SCHWAB_TRADER_BASE;
  const cleanEndpoint = isMarketData ? endpoint.replace('/marketdata', '') : endpoint;
  const url = `${baseUrl}${cleanEndpoint}`;

  const method = options.method || 'GET';
  // Only set Content-Type on non-GET requests — sending Content-Type on GET
  // causes Schwab API to reject with 400/500 for some endpoints.
  const baseHeaders = {
    'Authorization': `Bearer ${tokens.accessToken}`,
    'Accept': 'application/json',
    ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers,
  };

  const response = await fetch(url, {
    ...options,
    method,
    headers: baseHeaders,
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
        throw new Error(`Schwab API error: ${retryResponse.status}: ${errBody}`);
      }
      return retryResponse.json();
    } catch {
      await clearTokens();
      throw new Error('Session expired. Please re-authenticate with Schwab.');
    }
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Schwab API error (${response.status}): ${errBody}`);
  }

  return response.json();
}
