
import { mockBroker } from './mockBroker';
import { schwabClient } from './schwab';

/**
 * BrokerService
 * The unified interface that the UI consumes.
 * Switches between 'MOCK' and 'SCHWAB' based on configuration.
 */
class BrokerService {
    constructor() {
        this.provider = mockBroker; // Default to mock
        this.mode = 'MOCK';
    }

    setProvider(mode) {
        if (mode === 'SCHWAB') {
            this.provider = schwabClient;
            this.mode = 'SCHWAB';
        } else {
            this.provider = mockBroker;
            this.mode = 'MOCK';
        }
    }

    // --- Interface Methods ---

    async authenticate(credentials) {
        if (this.mode === 'SCHWAB') {
            // In a real app, this would involve the OAuth flow
            // For now, we simulate initializing the client
            schwabClient.initialize(credentials);
        }
        return this.provider.authenticate ? this.provider.authenticate() : true;
    }

    async getAccounts() {
        return this.provider.getAccounts();
    }

    async getQuote(symbol) {
        return this.provider.getQuote(symbol);
    }

    async getOptionChain(symbol, params) {
        return this.provider.getOptionChain(symbol, params);
    }

    async getPriceHistory(symbol, params) {
        return this.provider.getPriceHistory(symbol, params);
    }

    async placeOrder(order) {
        return this.provider.placeOrder(order);
    }
}

export const broker = new BrokerService();
