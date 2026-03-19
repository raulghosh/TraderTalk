import { marketQuotes, trades } from '@/lib/mockData';

/**
 * MockBrokerService
 * Adapts mockData.js exports to the unified BrokerService interface.
 */
class MockBrokerService {
    constructor() {
        this.name = 'Plasma Mock';
        this.isConnected = true;
    }

    async authenticate() {
        return true;
    }

    async getAccounts() {
        return [
            {
                accountNumber: '123456789',
                type: 'MARGIN',
                cashBalance: 125400.00,
                equity: 168420.00,
                trades: trades,
            }
        ];
    }

    async getQuote(symbol) {
        const base = marketQuotes[symbol] || { symbol, price: 100.00, change: 0, changePct: 0 };
        const volatility = 0.002;
        const change = base.price * volatility * (Math.random() - 0.5);
        const newPrice = base.price + change;
        
        return {
            ...base,
            price: parseFloat(newPrice.toFixed(2)),
            change: parseFloat((base.change + change).toFixed(2)),
            changePct: parseFloat(((base.change + change) / base.price * 100).toFixed(2))
        };
    }

    async placeOrder(order) {
        console.log('Mock Order Placed:', order);
        return { orderId: `mock-${Date.now()}`, status: 'FILLED' };
    }
}

export const mockBroker = new MockBrokerService();
