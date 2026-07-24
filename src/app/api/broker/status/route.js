import { NextResponse } from 'next/server';
import { getAllBrokerStatuses } from '@/lib/brokerAbstract';

/**
 * GET /api/broker/status
 * Returns connection status of all registered brokers.
 *
 * Response:
 * {
 *   "brokers": [
 *     { "id": "schwab", "name": "Charles Schwab", "connected": true, "accounts": 2 },
 *     { "id": "ibkr", "name": "Interactive Brokers", "connected": false },
 *     ...
 *   ]
 * }
 */
export async function GET() {
  try {
    const brokers = await getAllBrokerStatuses();
    return NextResponse.json({ brokers });
  } catch (err) {
    console.error('[API] /api/broker/status error:', err.message);
    return NextResponse.json(
      { error: 'Failed to fetch broker statuses', detail: err.message },
      { status: 500 }
    );
  }
}
