import { NextResponse } from 'next/server';
import { exchangeCodeForTokens } from '@/lib/schwabServer';

const COOKIE_NAME = 'schwab_tokens';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  if (error) {
    console.error('[Schwab Callback] Error from Schwab:', error);
    return NextResponse.redirect(
      new URL('/settings/integrations?status=error&message=' + encodeURIComponent(error), request.url)
    );
  }

  if (!code) {
    return NextResponse.redirect(
      new URL('/settings/integrations?status=error&message=missing_code', request.url)
    );
  }

  try {
    console.log('[Schwab Callback] Exchanging code for tokens...');
    const tokens = await exchangeCodeForTokens(code);
    console.log('[Schwab Callback] Token exchange successful. Scope:', tokens.scope);

    // Encrypt + serialize the tokens
    const { encrypt } = await import('@/lib/schwabServer');
    const encrypted = encrypt(JSON.stringify(tokens));

    // Build the redirect response and set the cookie DIRECTLY on it
    // We force the redirect to '127.0.0.1' because Schwab only allows 127.0.0.1 callbacks.
    // This ensures the cookie domain (set by the 127.0.0.1 callback) matches the app you're looking at.
    const origin = process.env.NODE_ENV === 'production' 
      ? new URL(request.url).origin 
      : 'https://127.0.0.1:3000';
      
    const redirectUrl = new URL('/settings/integrations?status=success', origin);
    const response = NextResponse.redirect(redirectUrl);
    
    // secure: true when running over HTTPS (--experimental-https or production)
    const isHttps = request.url.startsWith('https://');
    response.cookies.set(COOKIE_NAME, encrypted, {
      httpOnly: true,
      secure: isHttps || process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    console.log('[Schwab Callback] Cookie set on redirect response. Redirecting...');
    return response;
  } catch (err) {
    console.error('[Schwab Callback] Token exchange failed:', err.message);
    return NextResponse.redirect(
      new URL('/settings/integrations?status=error&message=' + encodeURIComponent(err.message), request.url)
    );
  }
}
