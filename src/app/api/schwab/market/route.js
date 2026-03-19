import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/schwab/market?type=movers&index=$SPX
 * GET /api/schwab/market?type=pricehistory&symbol=SPY&periodType=month&period=1
 * Proxy for Schwab Market Data endpoints.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type');

  try {
    if (type === 'movers') {
      const index = searchParams.get('index') || '$SPX';
      const data = await schwabFetch(`/marketdata/movers/${encodeURIComponent(index)}`);
      return NextResponse.json(data);
    }

    if (type === 'pricehistory') {
      const symbol = searchParams.get('symbol');
      if (!symbol) {
        return NextResponse.json({ error: 'symbol is required for pricehistory' }, { status: 400 });
      }
      const params = new URLSearchParams();
      ['periodType', 'period', 'frequencyType', 'frequency', 'startDate', 'endDate'].forEach(k => {
        const v = searchParams.get(k);
        if (v) params.set(k, v);
      });
      const data = await schwabFetch(
        `/marketdata/pricehistory?symbol=${encodeURIComponent(symbol)}&${params.toString()}`
      );
      return NextResponse.json(data);
    }

    return NextResponse.json({ error: 'Invalid type. Use movers or pricehistory.' }, { status: 400 });
  } catch (err) {
    const status = err.message.includes('Not authenticated') ? 401 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
