import { NextResponse } from 'next/server';
import { getTokens, refreshAccessToken, setTokens } from '@/lib/schwabServer';

/**
 * POST /api/schwab/token
 * Manually refresh the access token using the stored refresh token.
 */
export async function POST() {
  try {
    const tokens = await getTokens();
    if (!tokens) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const newTokens = await refreshAccessToken(tokens.refreshToken);
    await setTokens(newTokens);

    return NextResponse.json({ success: true, expiresAt: newTokens.expiresAt });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
