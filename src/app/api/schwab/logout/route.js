import { NextResponse } from 'next/server';
import { clearTokens } from '@/lib/schwabServer';

/**
 * POST /api/schwab/logout
 * Clears stored tokens, disconnecting from Schwab.
 */
export async function POST() {
  await clearTokens();
  return NextResponse.json({ success: true });
}
