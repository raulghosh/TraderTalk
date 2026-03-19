import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/schwab/transactions?startDate=...&endDate=...&types=TRADE
 * Auto-detects the account hash and returns transaction history.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);

  try {
    // 1. Get account hash automatically
    const numbersData = await schwabFetch('/accounts/accountNumbers');
    if (!Array.isArray(numbersData) || numbersData.length === 0) {
      return NextResponse.json({ error: 'No accounts found' }, { status: 404 });
    }
    const accountHash = numbersData[0].hashValue;

    // 2. Build query params
    const params = new URLSearchParams();
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const types = searchParams.get('types') || 'TRADE';

    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    params.set('types', types);

    // 3. Fetch transactions
    const data = await schwabFetch(
      `/accounts/${encodeURIComponent(accountHash)}/transactions?${params.toString()}`
    );

    return NextResponse.json(Array.isArray(data) ? data : []);
  } catch (err) {
    console.error('[API] /transactions error:', err.message);
    const status = err.message.includes('Not authenticated') ? 401 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
