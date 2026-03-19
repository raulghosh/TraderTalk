import { NextResponse } from 'next/server';
import { getAuthorizationUrl } from '@/lib/schwabServer';

/**
 * GET /api/schwab/login
 * Redirects the user to Schwab's OAuth authorization page.
 */
export async function GET() {
  const url = getAuthorizationUrl();
  return NextResponse.redirect(url);
}
