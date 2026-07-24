import { NextResponse } from 'next/server';

const PUBLIC_PREFIXES = [
    '/login',
    '/api/auth/',
    '/_next/',
    '/favicon',
];

export function middleware(request) {
    const { pathname } = request.nextUrl;

    // Allow public routes
    if (PUBLIC_PREFIXES.some(p => pathname.startsWith(p))) {
        return NextResponse.next();
    }

    // Allow static file requests (have an extension)
    if (/\.\w+$/.test(pathname)) {
        return NextResponse.next();
    }

    // Require session cookie
    const session = request.cookies.get('plasma_session');
    if (!session?.value) {
        const loginUrl = new URL('/login', request.url);
        loginUrl.searchParams.set('from', pathname);
        return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
