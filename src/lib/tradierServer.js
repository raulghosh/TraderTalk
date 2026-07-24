/**
 * tradierServer.js — Tradier API client (server-side)
 *
 * Tradier uses simple Bearer token auth (no OAuth dance).
 * Use the sandbox environment for testing:
 *   TRADIER_API_KEY=<sandbox token>
 *   TRADIER_SANDBOX=true
 */

import { getDecryptedKey } from './credentialStore';

const PROD_BASE    = 'https://api.tradier.com/v1';
const SANDBOX_BASE = 'https://sandbox.tradier.com/v1';

function getBaseUrl() {
    return process.env.TRADIER_SANDBOX === 'true' ? SANDBOX_BASE : PROD_BASE;
}

function getApiKey() {
    // Check credential store first, fall back to env var
    const stored = getDecryptedKey('brokerKeys', 'tradier', 'apiKey');
    return stored || process.env.TRADIER_API_KEY || null;
}

export async function tradierFetch(endpoint) {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error('Tradier API key not configured');

    const url = `${getBaseUrl()}${endpoint}`;
    const res = await fetch(url, {
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Accept':        'application/json',
        },
    });

    if (!res.ok) {
        const text = await res.text();
        throw new Error(`Tradier API error ${res.status}: ${text.slice(0, 200)}`);
    }

    return res.json();
}

export async function getTradierStatus() {
    const apiKey = getApiKey();
    if (!apiKey) return { connected: false, error: 'API key not configured' };

    try {
        const data = await tradierFetch('/user/profile');
        const profile = data?.profile;
        return {
            connected: !!profile,
            account: profile?.account?.[0]?.account_number || null,
            name:    profile?.name || null,
        };
    } catch (err) {
        return { connected: false, error: err.message };
    }
}

export async function getTradierAccounts() {
    const data = await tradierFetch('/user/balances');
    return data?.accounts?.account || [];
}

export async function getTradierPositions(accountId) {
    if (!accountId) throw new Error('accountId is required');
    const data = await tradierFetch(`/accounts/${accountId}/positions`);
    const positions = data?.positions?.position;
    if (!positions) return [];
    return Array.isArray(positions) ? positions : [positions];
}

export async function getTradierQuote(symbols) {
    const syms = Array.isArray(symbols) ? symbols.join(',') : symbols;
    const data = await tradierFetch(`/markets/quotes?symbols=${encodeURIComponent(syms)}`);
    const quotes = data?.quotes?.quote;
    if (!quotes) return [];
    return Array.isArray(quotes) ? quotes : [quotes];
}
