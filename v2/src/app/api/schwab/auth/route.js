
import { NextResponse } from 'next/server';

/**
 * GET /api/schwab/auth
 * Handles the OAuth2 callback from Schwab.
 * 
 * Flow:
 * 1. User is redirected here with ?code=AUTHORIZATION_CODE
 * 2. We exchange the code for an access token + refresh token
 * 3. We store the tokens (in a real app, securely in DB/Session; here, logged or returned)
 * 4. Redirect user back to /settings/integrations?status=success
 */
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const error = searchParams.get('error');

    if (error) {
        return NextResponse.redirect(new URL('/settings/integrations?error=' + error, request.url));
    }

    if (!code) {
        return NextResponse.json({ error: 'Missing authorization code' }, { status: 400 });
    }

    console.log('[Schwab Auth] Received code:', code);

    // Exchange code for token (Simulated)
    // In a real implementation:
    // const tokenResponse = await fetch('https://api.schwab.com/v1/oauth/token', { ... });

    // Mock successful token exchange
    const mockTokens = {
        accessToken: 'mock-access-token-' + Date.now(),
        refreshToken: 'mock-refresh-token-' + Date.now(),
        expiresIn: 1800,
        scope: 'readonly trading'
    };

    console.log('[Schwab Auth] Mock tokens generated:', mockTokens);

    // Redirect back to app with success
    return NextResponse.redirect(new URL('/settings/integrations?status=success', request.url));
}
