import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/schwab/accounts
 * Returns all linked accounts with positions and balances.
 */
export async function GET() {
  try {
    console.log('[API] Fetching /accounts?fields=positions');
    const data = await schwabFetch('/accounts?fields=positions');
    // Ensure we send an array back to the dashboard
    const arrayData = Array.isArray(data) ? data : [data];
    return NextResponse.json(arrayData);
  } catch (err) {
    console.error('[API] /accounts error:', err.message);
    const status = err.message.includes('Not authenticated') ? 401 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
