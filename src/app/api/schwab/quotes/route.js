import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/schwab/quotes?symbols=SPY,AAPL,TSLA,...
 * Returns real-time quotes for the given symbols.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const symbols = searchParams.get('symbols');

  if (!symbols) {
    return NextResponse.json({ error: 'symbols parameter is required' }, { status: 400 });
  }

  try {
    const data = await schwabFetch(`/marketdata/quotes?symbols=${encodeURIComponent(symbols)}`);
    return NextResponse.json(data);
  } catch (err) {
    const status = err.message.includes('Not authenticated') ? 401 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
