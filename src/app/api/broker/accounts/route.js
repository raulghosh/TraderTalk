import { NextResponse } from 'next/server';
import { getUnifiedAccounts } from '@/lib/brokerAbstract';

/**
 * GET /api/broker/accounts
 * Fetches accounts from all connected brokers, or from specified ones.
 *
 * Query params:
 *   ?brokers=schwab,ibkr  — comma-separated list of broker IDs (optional)
 *
 * Response: Array of normalized account objects, each with a `brokerId` field.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const brokersParam = searchParams.get('brokers');

    // Parse broker filter if provided
    const brokerIds = brokersParam
      ? brokersParam.split(',').map((b) => b.trim()).filter(Boolean)
      : null;

    const accounts = await getUnifiedAccounts(brokerIds);
    return NextResponse.json(accounts);
  } catch (err) {
    console.error('[API] /api/broker/accounts error:', err.message);
    const status = err.message.includes('Not authenticated') ? 401 : 500;
    return NextResponse.json(
      { error: 'Failed to fetch accounts', detail: err.message },
      { status }
    );
  }
}
