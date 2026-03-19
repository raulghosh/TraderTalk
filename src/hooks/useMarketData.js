
'use client';

import { useState, useEffect, useRef } from 'react';
import { broker } from '@/services/broker';

/**
 * useMarketData Hook
 * Subscribes to real-time market data for a list of symbols.
 * Handles polling or WebSocket connection based on the broker provider.
 */
export function useMarketData(symbols = [], intervalMs = 3000) {
    const [data, setData] = useState({});
    const [loading, setLoading] = useState(true);
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;

        const fetchData = async () => {
            try {
                const promises = symbols.map(async (sym) => {
                    try {
                        const quote = await broker.getQuote(sym);
                        return { symbol: sym, ...quote };
                    } catch (e) {
                        console.error(`Failed to fetch quote for ${sym}`, e);
                        return null;
                    }
                });

                const results = await Promise.all(promises);
                const newData = {};
                results.forEach(r => {
                    if (r) newData[r.symbol] = r;
                });

                if (mounted.current) {
                    setData(prev => ({ ...prev, ...newData }));
                    setLoading(false);
                }
            } catch (err) {
                console.error('Market data fetch error:', err);
            }
        };

        // Initial fetch
        fetchData();

        // Set up polling
        // In a real Schwab implementation, this would establish a WebSocket connection
        const intervalId = setInterval(fetchData, intervalMs);

        return () => {
            mounted.current = false;
            clearInterval(intervalId);
        };
    }, [JSON.stringify(symbols), intervalMs]);

    return { data, loading };
}
