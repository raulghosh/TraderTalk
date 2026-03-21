import { NextResponse } from 'next/server';
import { getActiveAlerts, checkAlerts } from '@/lib/alertStore';
import { schwabFetch } from '@/lib/schwabServer';

export async function GET() {
    const active = getActiveAlerts();
    if (active.length === 0) {
        return NextResponse.json({ triggered: [], checked: 0 });
    }

    const symbols = [...new Set(active.map(a => a.symbol).filter(Boolean))];
    const prices  = {};

    try {
        const encoded = symbols.map(s => encodeURIComponent(s)).join('%2C');
        const data    = await schwabFetch(`/marketdata/quotes?symbols=${encoded}`);
        for (const [sym, q] of Object.entries(data || {})) {
            const quote = q?.quote || {};
            const price = quote.lastPrice ?? quote.closePrice ?? null;
            if (price != null) prices[sym] = price;
        }
    } catch {
        return NextResponse.json({ triggered: [], checked: 0, error: 'prices unavailable' });
    }

    const triggered = checkAlerts(prices);
    return NextResponse.json({ triggered, checked: Object.keys(prices).length });
}
