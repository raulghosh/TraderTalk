// ============================================================
// Unified Broker Interface — Multi-Broker Abstraction Layer
// Normalizes data from any connected broker into a single API
// ============================================================

import { getTokens as getSchwabTokens, schwabFetch } from './schwabServer.js';
import {
  BROKER_INFO as IBKR_INFO,
  getIBKRStatus, getIBKRAccounts, getIBKRPositions, getIBKRBalances,
} from './ibkrServer.js';
import {
  BROKER_INFO as TASTYTRADE_INFO,
  getTastytradeStatus, getTastytradeAccounts, getTastytradePositions, getTastytradeBalances,
} from './tastytradeServer.js';
import {
  BROKER_INFO as ETRADE_INFO,
  getETradeStatus, getETradeAccounts, getETradePositions, getETradeBalances,
} from './etradeServer.js';
import {
  BROKER_INFO as TRADESTATION_INFO,
  getTradeStationStatus, getTradeStationAccounts, getTradeStationPositions, getTradeStationBalances,
} from './tradestationServer.js';

// --- Broker Registry ---

const SCHWAB_INFO = {
  id: 'schwab',
  name: 'Charles Schwab',
  type: 'full-service',
  authType: 'oauth2',
  sandboxAvailable: false,
};

/**
 * Registry mapping broker IDs to their status/accounts/positions/balances functions.
 * Each entry provides a uniform interface regardless of underlying API differences.
 */
const BROKER_REGISTRY = {
  schwab: {
    info: SCHWAB_INFO,
    getStatus: async () => {
      try {
        const tokens = await getSchwabTokens();
        return { connected: !!tokens, expiresAt: tokens?.expiresAt || null };
      } catch (err) {
        console.warn('[Schwab] Status check failed:', err.message);
        return { connected: false };
      }
    },
    getAccounts: async () => {
      try {
        const data = await schwabFetch('/accounts?fields=positions');
        const accounts = Array.isArray(data) ? data : [data];
        return accounts.map((acct) => {
          const info = acct.securitiesAccount || acct;
          return {
            accountId: info.accountNumber || info.accountId,
            accountTitle: info.accountNumber || 'Schwab Account',
            accountType: info.type || 'unknown',
            currency: 'USD',
            brokerId: 'schwab',
            brokerName: SCHWAB_INFO.name,
          };
        });
      } catch (err) {
        console.warn('[Schwab] Failed to fetch accounts:', err.message);
        return [];
      }
    },
    getPositions: async (accountId) => {
      try {
        const data = await schwabFetch(`/accounts/${accountId}?fields=positions`);
        const acct = data.securitiesAccount || data;
        const positions = acct.positions || [];
        return positions.map((pos) => ({
          symbol: pos.instrument?.symbol || 'UNKNOWN',
          quantity: pos.longQuantity || pos.shortQuantity || 0,
          averageCost: pos.averagePrice || 0,
          marketValue: pos.marketValue || 0,
          currentPrice: pos.currentDayProfitLossPercentage != null
            ? pos.averagePrice * (1 + pos.currentDayProfitLossPercentage / 100)
            : 0,
          unrealizedPnL: pos.currentDayProfitLoss || 0,
          instrumentType: pos.instrument?.assetType || 'EQUITY',
          currency: 'USD',
          accountId,
          brokerId: 'schwab',
          brokerName: SCHWAB_INFO.name,
        }));
      } catch (err) {
        console.warn(`[Schwab] Failed to fetch positions for ${accountId}:`, err.message);
        return [];
      }
    },
    getBalances: async (accountId) => {
      try {
        const data = await schwabFetch(`/accounts/${accountId}`);
        const acct = data.securitiesAccount || data;
        const bal = acct.currentBalances || acct.initialBalances || {};
        return {
          accountId,
          totalValue: bal.liquidationValue || bal.totalCash || 0,
          cashBalance: bal.cashBalance || bal.availableFunds || 0,
          buyingPower: bal.buyingPower || 0,
          marketValue: bal.longMarketValue || 0,
          currency: 'USD',
          brokerId: 'schwab',
          brokerName: SCHWAB_INFO.name,
        };
      } catch (err) {
        console.warn(`[Schwab] Failed to fetch balances for ${accountId}:`, err.message);
        return null;
      }
    },
  },

  ibkr: {
    info: IBKR_INFO,
    getStatus: getIBKRStatus,
    getAccounts: getIBKRAccounts,
    getPositions: getIBKRPositions,
    getBalances: getIBKRBalances,
  },

  tastytrade: {
    info: TASTYTRADE_INFO,
    getStatus: getTastytradeStatus,
    getAccounts: getTastytradeAccounts,
    getPositions: getTastytradePositions,
    getBalances: getTastytradeBalances,
  },

  etrade: {
    info: ETRADE_INFO,
    getStatus: getETradeStatus,
    getAccounts: getETradeAccounts,
    getPositions: getETradePositions,
    getBalances: getETradeBalances,
  },

  tradestation: {
    info: TRADESTATION_INFO,
    getStatus: getTradeStationStatus,
    getAccounts: getTradeStationAccounts,
    getPositions: getTradeStationPositions,
    getBalances: getTradeStationBalances,
  },
};

// --- Public API ---

/**
 * Get the list of all registered broker IDs.
 */
export function getRegisteredBrokers() {
  return Object.keys(BROKER_REGISTRY);
}

/**
 * Get broker info by ID.
 */
export function getBrokerInfo(brokerId) {
  return BROKER_REGISTRY[brokerId]?.info || null;
}

/**
 * Check connection status of all brokers (or specified ones).
 * Returns array of { id, name, connected, accounts?, ...extraStatus }.
 */
export async function getAllBrokerStatuses(brokerIds = null) {
  const ids = brokerIds || Object.keys(BROKER_REGISTRY);

  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const broker = BROKER_REGISTRY[id];
      if (!broker) return { id, name: id, connected: false, error: 'Unknown broker' };

      const status = await broker.getStatus();
      const result = {
        id,
        name: broker.info.name,
        connected: status.connected || false,
        authType: broker.info.authType,
      };

      // If connected, also fetch account count
      if (status.connected) {
        try {
          const accounts = await broker.getAccounts();
          result.accounts = accounts.length;
        } catch {
          result.accounts = status.accountCount || 0;
        }
      }

      return result;
    })
  );

  return results.map((r) =>
    r.status === 'fulfilled' ? r.value : { id: 'unknown', connected: false, error: r.reason?.message }
  );
}

/**
 * Fetch accounts from specified brokers (or all connected ones).
 * Returns a flat array of normalized account objects, each tagged with brokerId.
 *
 * @param {string[]|null} brokerIds - Array of broker IDs, or null for all connected
 */
export async function getUnifiedAccounts(brokerIds = null) {
  const ids = brokerIds || Object.keys(BROKER_REGISTRY);
  const allAccounts = [];

  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const broker = BROKER_REGISTRY[id];
      if (!broker) return [];

      // Check if connected first
      const status = await broker.getStatus();
      if (!status.connected) return [];

      return broker.getAccounts();
    })
  );

  for (const result of results) {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      allAccounts.push(...result.value);
    }
  }

  return allAccounts;
}

/**
 * Fetch and merge positions from all specified brokers.
 * Returns a flat array of normalized position objects.
 *
 * @param {string[]|null} brokerIds - Array of broker IDs, or null for all connected
 */
export async function getConsolidatedPositions(brokerIds = null) {
  // First get all accounts from the target brokers
  const accounts = await getUnifiedAccounts(brokerIds);
  const allPositions = [];

  const results = await Promise.allSettled(
    accounts.map(async (acct) => {
      const broker = BROKER_REGISTRY[acct.brokerId];
      if (!broker) return [];
      return broker.getPositions(acct.accountId);
    })
  );

  for (const result of results) {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      allPositions.push(...result.value);
    }
  }

  return allPositions;
}

/**
 * Fetch and sum balances from all specified brokers.
 * Returns { consolidated: { totalValue, cashBalance, buyingPower, marketValue }, byAccount: [...] }.
 *
 * @param {string[]|null} brokerIds - Array of broker IDs, or null for all connected
 */
export async function getConsolidatedBalances(brokerIds = null) {
  const accounts = await getUnifiedAccounts(brokerIds);
  const byAccount = [];

  const results = await Promise.allSettled(
    accounts.map(async (acct) => {
      const broker = BROKER_REGISTRY[acct.brokerId];
      if (!broker) return null;
      return broker.getBalances(acct.accountId);
    })
  );

  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) {
      byAccount.push(result.value);
    }
  }

  // Sum all balances into a consolidated total
  const consolidated = {
    totalValue: 0,
    cashBalance: 0,
    buyingPower: 0,
    marketValue: 0,
    currency: 'USD',
    accountCount: byAccount.length,
    brokerCount: new Set(byAccount.map((b) => b.brokerId)).size,
  };

  for (const bal of byAccount) {
    consolidated.totalValue += bal.totalValue || 0;
    consolidated.cashBalance += bal.cashBalance || 0;
    consolidated.buyingPower += bal.buyingPower || 0;
    consolidated.marketValue += bal.marketValue || 0;
  }

  return { consolidated, byAccount };
}
