import { NextResponse } from 'next/server';
import { getWatchlist, addToWatchlist } from '@/lib/watchlistStore';
import { schwabFetch } from '@/lib/schwabServer';

export async function GET() {
    try {
        const items = getWatchlist();
        // Enrich with live quotes if items exist
        if (items.length > 0) {
            try {
                const symbols = items.map(i => i.symbol).join(',');
                const quotes = await schwabFetch(`/marketdata/v1/quotes?symbols=${encodeURIComponent(symbols)}`);
                return NextResponse.json({ items: items.map(item => ({
                    ...item,
                    quote: quotes?.[item.symbol]?.quote || null,
                }))});
            } catch {
                return NextResponse.json({ items });
            }
        }
        return NextResponse.json({ items });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const { symbol, note } = await request.json();
        if (!symbol) return NextResponse.json({ error: 'symbol required' }, { status: 400 });
        const result = addToWatchlist(symbol, note);
        return NextResponse.json(result, { status: result.added ? 201 : 200 });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
