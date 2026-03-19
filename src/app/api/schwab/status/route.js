import { NextResponse } from 'next/server';
import { getTokens } from '@/lib/schwabServer';

/**
 * GET /api/schwab/status
 * Returns whether the user is currently authenticated with Schwab.
 */
export async function GET() {
  const tokens = await getTokens();
  return NextResponse.json({
    connected: !!tokens,
    expiresAt: tokens?.expiresAt || null,
  });
}
