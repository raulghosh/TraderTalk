import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/schwab/chains?symbol=AAPL&contractType=ALL&strikeCount=20
 * Proxies Schwab's /marketdata/v1/chains endpoint.
 */
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get('symbol');
    if (!symbol) return NextResponse.json({ error: 'symbol required' }, { status: 400 });

    try {
        const params = new URLSearchParams();
        params.set('symbol', symbol);
        params.set('contractType', searchParams.get('contractType') || 'ALL');
        if (searchParams.get('strikeCount')) params.set('strikeCount', searchParams.get('strikeCount'));
        if (searchParams.get('range'))       params.set('range', searchParams.get('range'));
        if (searchParams.get('fromDate'))    params.set('fromDate', searchParams.get('fromDate'));
        if (searchParams.get('toDate'))      params.set('toDate', searchParams.get('toDate'));
        if (searchParams.get('expMonth'))    params.set('expMonth', searchParams.get('expMonth'));

        const data = await schwabFetch(`/marketdata/chains?${params}`);
        return NextResponse.json(data);
    } catch (err) {
        console.error('[Chains]', err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
