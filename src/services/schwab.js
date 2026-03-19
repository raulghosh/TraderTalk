
/**
 * Schwab API Client
 * comprehensive client for the Charles Schwab Trader API.
 * 
 * Documentation Reference: https://developer.schwab.com/
 */

const BASE_URL = 'https://api.schwab-api.com/trader/v1';

class SchwabClient {
    constructor() {
        this.accessToken = null;
        this.refreshToken = null;
        this.tokenExpiry = null;
    }

    /**
     * Initialize with tokens if available
     */
    initialize(tokens) {
        this.accessToken = tokens.accessToken;
        this.refreshToken = tokens.refreshToken;
        this.tokenExpiry = tokens.expiry;
    }

    /**
     * Helper to handle headers and auth
     */
    async _headers() {
        // TODO: Implement token refresh logic here if expired
        return {
            'Authorization': `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json'
        };
    }

    async _get(endpoint, params = {}) {
        if (!this.accessToken) throw new Error('Not authenticated with Schwab');

        // Convert params to query string
        const url = new URL(`${BASE_URL}${endpoint}`);
        Object.keys(params).forEach(key => url.searchParams.append(key, params[key]));

        const response = await fetch(url.toString(), {
            method: 'GET',
            headers: await this._headers()
        });

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(`Schwab API Error ${response.status}: ${JSON.stringify(error)}`);
        }

        return response.json();
    }

    async _post(endpoint, body = {}) {
        if (!this.accessToken) throw new Error('Not authenticated with Schwab');

        const response = await fetch(`${BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: await this._headers(),
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            throw new Error(`Schwab API Error ${response.status}`);
        }

        return response.json();
    }

    // --- Account & Positions ---

    async getAccounts() {
        // fields: positions to get current holdings
        return this._get('/accounts', { fields: 'positions' });
    }

    async getAccount(accountNumber) {
        return this._get(`/accounts/${accountNumber}`, { fields: 'positions' });
    }

    // --- Market Data ---

    async getQuote(symbol) {
        return this._get(`/marketdata/${symbol}/quotes`);
    }

    async getOptionChain(symbol, params = {}) {
        return this._get(`/marketdata/chains`, { symbol, ...params });
    }

    async getPriceHistory(symbol, params = {}) {
        // params: periodType, period, frequencyType, frequency, startDate, endDate
        return this._get(`/marketdata/${symbol}/pricehistory`, params);
    }

    // --- Trading ---

    async placeOrder(accountNumber, orderSpec) {
        return this._post(`/accounts/${accountNumber}/orders`, orderSpec);
    }

    async cancelOrder(accountNumber, orderId) {
        if (!this.accessToken) throw new Error('Not authenticated');

        const response = await fetch(`${BASE_URL}/accounts/${accountNumber}/orders/${orderId}`, {
            method: 'DELETE',
            headers: await this._headers()
        });

        if (!response.ok) throw new Error(`Failed to cancel order ${orderId}`);
        return true;
    }
}

export const schwabClient = new SchwabClient();
